import { NextRequest, NextResponse } from "next/server";
import { addHikeRequest, getHikeRequests, getHikes } from "@/lib/google-sheets";
import { getAdminSession, getSignedInSession } from "@/lib/session";
import { allowHikeRequest, readHikeRequest, sameSitePost } from "@/lib/hike-request";
import { sendHikeRequestEmail } from "@/lib/email";
import { getUsers } from "@/lib/users";

const NO_STORE = { "Cache-Control": "private, no-store" };

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  try {
    const requests = await getHikeRequests();
    return NextResponse.json({ requests }, { headers: NO_STORE });
  } catch (error) {
    console.error("Error reading hike requests:", error);
    return NextResponse.json({ error: "Failed to read hike requests" }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(request: NextRequest) {
  const session = await getSignedInSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Sign in to send a hike request." }, { status: 401, headers: NO_STORE });
  }
  if (!sameSitePost(request)) {
    return NextResponse.json({ error: "This request did not come from the site." }, { status: 403, headers: NO_STORE });
  }
  if (!allowHikeRequest(session.user.email.toLowerCase())) {
    return NextResponse.json({ error: "Too many hike requests. Try again later." }, { status: 429, headers: NO_STORE });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Send the dates, party size, and note." }, { status: 400, headers: NO_STORE });
  }
  const parsed = readHikeRequest(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE });
  }

  try {
    const { hikes } = await getHikes();
    const known = new Set(hikes.map((hike) => hike.id));
    if (parsed.value.hikeIds.some((id) => !known.has(id))) {
      return NextResponse.json({ error: "One of the starred hikes is not on the list." }, { status: 400, headers: NO_STORE });
    }
    const saved = await addHikeRequest({
      email: session.user.email,
      name: session.user.name || "",
      arrival: parsed.value.arrival,
      departure: parsed.value.departure,
      hikeIds: parsed.value.hikeIds.join(","),
      partySize: String(parsed.value.partySize),
      note: parsed.value.note,
    });

    // Email is the path the site already uses for account mail. A failed send does not undo the saved request.
    try {
      const admins = (await getUsers()).filter((user) => user.role === "admin" && user.email);
      await Promise.all(
        admins.map((admin) =>
          sendHikeRequestEmail(admin.email, {
            name: saved.name,
            arrival: saved.arrival,
            departure: saved.departure,
            partySize: parsed.value.partySize,
            hikeIds: parsed.value.hikeIds,
            note: saved.note,
          }),
        ),
      );
    } catch (error) {
      console.error("Hike request saved, but the admin email failed:", error instanceof Error ? error.message : error);
    }

    return NextResponse.json({ ok: true, id: saved.id }, { headers: NO_STORE });
  } catch (error) {
    console.error("Error saving a hike request:", error);
    return NextResponse.json({ error: "The request could not be saved." }, { status: 500, headers: NO_STORE });
  }
}
