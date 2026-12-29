import CredentialsProvider from "next-auth/providers/credentials";
import { NextAuthOptions } from "next-auth";
import { randomUUID } from "crypto";

import { getUserByEmail, invalidateUsersCache, usersTableEnabled } from "@/lib/users";
import { readSessionVersion } from "@/lib/session-version";
import { clearFailedSignIns, recordFailedSignIn, signInWaitMinutes } from "@/lib/sign-in-limit";
import * as bcrypt from "bcryptjs";

// A bcrypt hash of a random throwaway password, made once per server at the same cost as the real ones (10). A
// password is checked against it when there is no such account, so a wrong email takes as long to answer as a wrong
// password and the timing doesn't tell anyone which addresses have accounts.
let standInHash: Promise<string> | undefined;
const getStandInHash = () => (standInHash ??= bcrypt.hash(randomUUID(), 10));

// The DynamoDB table named by USERS_TABLE is the only list of people who can sign in. There is no
// built-in admin or guest password and no Google sign-in. A session ends when that account is gone,
// or when its session version no longer matches the one stored at sign-in.
export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = credentials?.email?.trim() ?? "";
        const password = credentials?.password ?? "";
        if (!email || !password) return null;

        // Too many wrong passwords for this address lately (lib/sign-in-limit.ts). The sign-in page shows this message.
        const wait = signInWaitMinutes(email);
        if (wait) {
          throw new Error(`Too many failed sign-ins for this email. Try again in ${wait} minute${wait === 1 ? "" : "s"}.`);
        }

        let user: Awaited<ReturnType<typeof getUserByEmail>> = null;
        try {
          user = await getUserByEmail(email);
        } catch (error) {
          // The account table can't be read just now, or USERS_TABLE is missing. That isn't a wrong
          // password, so it doesn't count against the address. The sign-in page shows its usual message.
          console.error("Auth error:", error);
          return null;
        }

        let matches = false;
        try {
          matches = await bcrypt.compare(password, user?.password || (await getStandInHash()));
        } catch {
          // A stored hash that isn't a bcrypt hash matches nothing.
        }

        if (user && user.password && matches) {
          clearFailedSignIns(email);
          return {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            mustChangePassword: user.mustChangePassword ?? false,
            sessionVersion: readSessionVersion(user.sessionVersion),
          };
        }

        recordFailedSignIn(email);
        return null;
      },
    }),
  ],
  callbacks: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async jwt({ token, user, trigger }: any) {
      if (user) {
        token.role = user.role;
        token.mustChangePassword = user.mustChangePassword;
        token.sessionVersion = readSessionVersion(user.sessionVersion);
      }

      // Every check reads the account again, so a new role, a forced password reset or a removed account takes
      // effect at once. Someone who must change their password, or a page that has just changed the account, gets
      // the sheet itself rather than this server's 15-second copy. Nothing the browser sends can change these values.
      if (token.mustChangePassword || trigger === "update") invalidateUsersCache();

      let account;
      try {
        account = token.email ? await getUserByEmail(token.email) : null;
      } catch (error) {
        // A missing USERS_TABLE is a configuration fault, not a brief outage: end the session.
        // If the table is set but can't be read just now, keep the session rather than signing everyone out.
        console.error("Could not re-check the signed-in account:", error);
        if (!usersTableEnabled()) throw error;
        return token;
      }

      // No such account: it was removed, or the session comes from a sign-in the site no longer has.
      // Throwing ends the session: NextAuth treats it as signed out and clears the cookie.
      if (!account) throw new Error("The signed-in account is not in the accounts table");

      // A password change or an expiry bumps the account's session version. Other sessions still carry the
      // old number and end here. The session that just changed its own password asks for an update, and that
      // refresh is allowed to take the new number so it stays signed in.
      const accountVersion = readSessionVersion(account.sessionVersion);
      if (trigger === "update" || user) {
        token.sessionVersion = accountVersion;
      } else if (readSessionVersion(token.sessionVersion) !== accountVersion) {
        throw new Error("The signed-in session is no longer current");
      }

      token.role = account.role;
      token.mustChangePassword = account.mustChangePassword ?? false;
      return token;
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async session({ session, token }: any) {
      if (session.user) {
        session.user.role = token.role;
        session.user.mustChangePassword = token.mustChangePassword;
      }
      return session;
    },
  },
  pages: {
    signIn: '/auth/signin',
  },
};
