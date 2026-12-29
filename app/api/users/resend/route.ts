import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/session";
import { getUserByEmail, updateUser } from "@/lib/google-sheets";
import { sendWelcomeEmail, sendPasswordResetEmail } from "@/lib/email";
import { generateTempPassword } from "@/lib/temp-password";
import * as bcrypt from "bcryptjs";

// Saves a change to an account. Returns the row as Google says it now is, or null if nothing was saved: Google refused,
// or the row is gone.
async function save(...change: Parameters<typeof updateUser>) {
  try {
    return await updateUser(...change);
  } catch (error) {
    console.error("Could not save the account:", error instanceof Error ? error.message : error);
    return null;
  }
}

export async function POST(req: Request) {
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const action = body?.action;

    if (!email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    const user = await getUserByEmail(email);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (action === "expire_only") {
      // Expire password without generating new temp password
      const saved = await save(email, { mustChangePassword: true });
      if (!saved?.mustChangePassword) {
        return NextResponse.json({ error: "The change could not be saved. Please try again." }, { status: 500 });
      }
      return NextResponse.json({ message: `Password expired for ${email}` });
    }

    // Generate fresh temporary password
    const rawTempPassword = generateTempPassword();
    const hashedPassword = await bcrypt.hash(rawTempPassword, 10);

    // Only a password the sheet really holds may go out. Otherwise the person gets one that doesn't work, and the admin
    // believes the old one was replaced while it still works.
    const saved = await save(email, { password: hashedPassword, mustChangePassword: true });
    if (saved?.password !== hashedPassword) {
      return NextResponse.json(
        {
          error:
            "The new password could not be saved, so no email was sent. The old password still works. Please try again.",
        },
        { status: 500 },
      );
    }

    let emailResult: { success: boolean; simulated?: boolean } = { success: false, simulated: false };

    if (user.role === "admin") {
      emailResult = await sendWelcomeEmail({
        email: user.email,
        name: user.name,
        role: user.role,
        tempPassword: rawTempPassword,
      });
    } else {
      emailResult = await sendPasswordResetEmail({
        email: user.email,
        name: user.name,
        tempPassword: rawTempPassword,
      });
    }

    return NextResponse.json({
      message: `New temporary password generated and email sent to ${email}`,
      tempPassword: rawTempPassword,
      emailSent: emailResult.success,
      emailSimulated: emailResult.simulated,
    });
  } catch (error) {
    console.error("Error resending email:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
