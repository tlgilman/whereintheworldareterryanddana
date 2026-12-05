import { getServerSession, type Session } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/options";

/**
 * The session of whoever is asking, or null if they aren't signed in.
 *
 * Someone who still has to replace a temporary password counts as signed out here, so every route that uses this
 * refuses them, admins included. Until they choose their own password, that sign-in reaches only the change-password
 * page and PUT /api/users, which reads the session itself and lets them save a new password and nothing else.
 * A session that can't be read counts as signed out too.
 */
export async function getSignedInSession(): Promise<Session | null> {
  try {
    const session = await getServerSession(authOptions);
    return session?.user && !session.user.mustChangePassword ? session : null;
  } catch (error) {
    console.error("Could not read the session, so treating this request as signed out:", error);
    return null;
  }
}

/** The session of a signed-in admin, as getSignedInSession sees it, or null. */
export async function getAdminSession(): Promise<Session | null> {
  const session = await getSignedInSession();
  return session?.user?.role === "admin" ? session : null;
}
