import { NextResponse } from 'next/server';
import { getAdminSession } from "@/lib/session";

export async function GET() {
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const checks = {
    env: {
      GOOGLE_SHEET_ID: !!process.env.GOOGLE_SHEET_ID,
      GOOGLE_SERVICE_ACCOUNT_EMAIL: !!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      GOOGLE_PRIVATE_KEY: !!process.env.GOOGLE_PRIVATE_KEY,
      NEXTAUTH_SECRET: !!process.env.NEXTAUTH_SECRET,
      NEXTAUTH_URL: !!process.env.NEXTAUTH_URL,
      USERS_TABLE: !!process.env.USERS_TABLE,
    },
    connectivity: {
      googleSheets: false,
      error: null as string | null,
    },
    timestamp: new Date().toISOString(),
  };

  try {
    // Dynamically import to catch initialization errors
    const { getDoc } = await import('@/lib/google-sheets');
    const doc = await getDoc();
    await doc.loadInfo();
    checks.connectivity.googleSheets = true;
  } catch (error: unknown) {
    if (error instanceof Error) {
      checks.connectivity.error = error.message;
    } else {
      checks.connectivity.error = String(error);
    }
  }

  return NextResponse.json(checks);
}
