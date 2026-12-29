import { NextResponse } from 'next/server';
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/options";
import { getAdminSession } from "@/lib/session";
import { createUser, getUserByEmail, getUsers, updateUser } from "@/lib/google-sheets";
import { sendWelcomeEmail } from "@/lib/email";
import { generateTempPassword } from "@/lib/temp-password";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-rules";
import { clearFailedSignIns, recordFailedSignIn, signInWaitMinutes } from "@/lib/sign-in-limit";
import * as bcrypt from "bcryptjs";

const TOO_SHORT = `A password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
const ROLES = new Set(["admin", "user", "guest"]);
const MAX_NAME = 80;
const MAX_EMAIL = 254;
const MAX_PASSWORD = 200;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const asText = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export async function GET() {
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const allUsers = await getUsers();
    // Strip passwords before returning
    const safeUsers = allUsers.map(({ password: _p, ...u }) => u);
    return NextResponse.json(safeUsers);
  } catch (error) {
    console.error('Error fetching users:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const name = asText(body?.name);
    const email = asText(body?.email);
    const role = asText(body?.role);
    const password = body?.password;

    if (!name || !email || !role) {
      return NextResponse.json({ error: 'Missing required fields (name, email, role)' }, { status: 400 });
    }
    if (name.length > MAX_NAME) {
      return NextResponse.json({ error: `A name must be at most ${MAX_NAME} characters long.` }, { status: 400 });
    }
    if (email.length > MAX_EMAIL || !EMAIL.test(email)) {
      return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
    }
    if (!ROLES.has(role)) {
      return NextResponse.json({ error: 'Role must be admin, user or guest.' }, { status: 400 });
    }

    const existingUser = await getUserByEmail(email);
    if (existingUser) {
      return NextResponse.json({ error: 'User already exists' }, { status: 409 });
    }

    // An admin may type the first password instead of having one made. It is temporary either way, but until it is
    // replaced it signs in like any other, so it has to be as long as one.
    const customPassword = typeof password === 'string' ? password.trim() : '';
    if (customPassword && customPassword.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json({ error: TOO_SHORT }, { status: 400 });
    }
    if (customPassword.length > MAX_PASSWORD) {
      return NextResponse.json({ error: `A password must be at most ${MAX_PASSWORD} characters long.` }, { status: 400 });
    }
    const rawTempPassword = customPassword || generateTempPassword();
    const hashedPassword = await bcrypt.hash(rawTempPassword, 10);

    const newUser = await createUser({
      id: crypto.randomUUID(),
      name,
      email,
      password: hashedPassword,
      role: role as "admin" | "user" | "guest",
      mustChangePassword: true,
    });

    // Send welcome email with role-customized content
    let emailResult: { success: boolean; simulated?: boolean } = { success: false, simulated: false };
    try {
      emailResult = await sendWelcomeEmail({
        email: newUser.email,
        name: newUser.name,
        role: newUser.role,
        tempPassword: rawTempPassword,
      });
    } catch (e) {
      console.error("Failed to send welcome email:", e);
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password: _p, ...userWithoutPassword } = newUser;
    return NextResponse.json({
      ...userWithoutPassword,
      tempPassword: rawTempPassword,
      emailSent: emailResult.success,
      emailSimulated: emailResult.simulated,
    });
  } catch (error) {
    console.error('Error creating user:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const session = await getServerSession(authOptions);
  const ownEmail = session?.user?.email;

  if (!session || !ownEmail) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // A temporary password can do one thing: replace itself. Until it has, this person may only save a new password
  // for their own account, admin or not; every other route refuses them (lib/session.ts).
  const mustChangePassword = Boolean(session.user?.mustChangePassword);

  try {
    const body = await req.json();
    const { password, name, email, currentPassword } = body;

    if (mustChangePassword && (password === undefined || password === '')) {
      return NextResponse.json({ error: 'Choose a new password first.' }, { status: 403 });
    }

    // People change their own account; an admin may name someone else's by email.
    const targetEmail: string =
      !mustChangePassword && session.user?.role === 'admin' && typeof email === 'string' && email ? email : ownEmail;
    const isOwnAccount = targetEmail.toLowerCase() === ownEmail.toLowerCase();

    const updates: Record<string, string | boolean> = {};
    if (!mustChangePassword && typeof name === 'string' && name.trim()) {
      const trimmed = name.trim();
      if (trimmed.length > MAX_NAME) {
        return NextResponse.json({ error: `A name must be at most ${MAX_NAME} characters long.` }, { status: 400 });
      }
      updates.name = trimmed;
    }
    if (password !== undefined && password !== '') {
      if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
        return NextResponse.json({ error: TOO_SHORT }, { status: 400 });
      }
      if (password.length > MAX_PASSWORD) {
        return NextResponse.json({ error: `A password must be at most ${MAX_PASSWORD} characters long.` }, { status: 400 });
      }
      // A voluntary change of one's own password needs the current one. The forced change after a temporary
      // password does not: that person has just signed in with it. An admin setting someone else's password
      // does not either.
      if (isOwnAccount && !mustChangePassword) {
        const wait = signInWaitMinutes(ownEmail);
        if (wait) {
          return NextResponse.json(
            { error: `Too many failed sign-ins for this email. Try again in ${wait} minute${wait === 1 ? "" : "s"}.` },
            { status: 429 },
          );
        }
        if (typeof currentPassword !== "string" || !currentPassword) {
          return NextResponse.json({ error: "Enter your current password." }, { status: 400 });
        }
        const account = await getUserByEmail(ownEmail);
        let matches = false;
        try {
          matches = Boolean(account?.password) && (await bcrypt.compare(currentPassword, account?.password || ""));
        } catch {
          matches = false;
        }
        if (!matches) {
          recordFailedSignIn(ownEmail);
          return NextResponse.json({ error: "The current password is not right." }, { status: 403 });
        }
        clearFailedSignIns(ownEmail);
      }
      updates.password = await bcrypt.hash(password, 10);
      // Saving a new password is the only thing that clears "must change password", and the request can't set
      // the flag itself. Someone who sets their own password is done; a password an admin sets for someone else
      // still has to be replaced at that person's next sign-in.
      updates.mustChangePassword = !isOwnAccount;
    }

    const updatedUser = await updateUser(targetEmail, updates);
    
    if (!updatedUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password: _p, ...userWithoutPassword } = updatedUser;
    return NextResponse.json(userWithoutPassword);

  } catch (error) {
    console.error('Error updating user:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
