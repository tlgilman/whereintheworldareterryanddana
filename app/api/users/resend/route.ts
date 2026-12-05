import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/session";
import { getUserByEmail, updateUser } from "@/lib/google-sheets";
import { sendWelcomeEmail, sendPasswordResetEmail } from "@/lib/email";
import { generateTempPassword } from "@/lib/temp-password";
import * as bcrypt from "bcryptjs";

export async function POST(req: Request) {
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { email, action } = body;

    if (!email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    const user = await getUserByEmail(email);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (action === "expire_only") {
      // Expire password without generating new temp password
      await updateUser(email, { mustChangePassword: true });
      return NextResponse.json({ message: `Password expired for ${email}` });
    }

    // Generate fresh temporary password
    const rawTempPassword = generateTempPassword();
    const hashedPassword = await bcrypt.hash(rawTempPassword, 10);

    await updateUser(email, {
      password: hashedPassword,
      mustChangePassword: true,
    });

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
