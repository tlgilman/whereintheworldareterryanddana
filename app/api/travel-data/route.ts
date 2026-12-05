import { NextResponse } from 'next/server';
import { fetchTravelData } from '@/lib/google-sheets';
import { getAdminSession } from "@/lib/session";

export async function GET() {
  try {
    // We can add caching here later if needed
    const data = await fetchTravelData();
    
    // If Google Sheets fails or returns empty (e.g. no creds yet), 
    // we could fallback to the static file, but for now let's return what we have.
    // In a real scenario, we might want to merge or fallback.
    
    return NextResponse.json(data);
  } catch (error) {
    console.error('API Error:', error);
    // Anyone can call this, so a visitor only learns that it failed. The reason goes to an administrator
    // alone (the admin dashboard shows it); the full error, with its stack, stays in the server log.
    const details = (await getAdminSession())
      ? (error instanceof Error ? error.message : String(error))
      : undefined;
    return NextResponse.json({ error: 'Failed to fetch travel data', details }, { status: 500 });
  }
}

export async function POST(request: Request) {
  // Check if user is admin
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await request.json(); // Consume body even if unused for now
    // Here we would call addTrip or updateTrip from lib/google-sheets
    // For now, just return success
    return NextResponse.json({ success: true, message: "Trip added (simulation)" });
  } catch {
    return NextResponse.json({ error: 'Failed to update data' }, { status: 500 });
  }
}
