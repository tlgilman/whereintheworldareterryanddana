import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/options";
import { trackVisit } from "@/lib/google-sheets";
import { parseUserAgent } from "@/lib/user-agent-parser";
import { cleanPath, cleanReferrer, cleanText, isBot, isLocalAddress, visitorIp } from "@/lib/visitor-rules";

// One row per person per page: this server instance remembers what it counted in the last 30 minutes, so a reload
// or a second tab isn't a new visit. It also writes at most 20 rows a minute, so a flood of requests can't use up
// the Google Sheets write quota the rest of the site depends on.
const REPEAT_WINDOW_MS = 30 * 60 * 1000;
const MAX_ROWS_PER_MINUTE = 20;
const MAX_REMEMBERED = 5000;
const lastCounted = new Map<string, number>();
let recentWrites: number[] = [];

const countedRecently = (key: string, now: number) => {
  const last = lastCounted.get(key);
  if (last !== undefined && now - last < REPEAT_WINDOW_MS) return true;
  if (lastCounted.size >= MAX_REMEMBERED) {
    for (const [k, t] of lastCounted) if (now - t >= REPEAT_WINDOW_MS) lastCounted.delete(k);
    if (lastCounted.size >= MAX_REMEMBERED) lastCounted.clear();
  }
  lastCounted.set(key, now);
  return false;
};

const tooManyWrites = (now: number) => {
  recentWrites = recentWrites.filter((t) => now - t < 60_000);
  if (recentWrites.length >= MAX_ROWS_PER_MINUTE) return true;
  recentWrites.push(now);
  return false;
};

const notCounted = (reason: string) => NextResponse.json({ success: true, counted: false, reason });

export async function POST(request: NextRequest) {
  try {
    const raw = await request.json().catch(() => null);
    const body: { path?: unknown; referrer?: unknown } = raw && typeof raw === "object" ? raw : {};

    const userAgent = cleanText(request.headers.get("user-agent"), 400);
    if (isBot(userAgent)) return notCounted("bot");

    const path = cleanPath(body.path);
    if (!path) return notCounted("not a page");

    // The site's own signed-in users aren't visitors.
    if (await getServerSession(authOptions)) return notCounted("signed in");

    const ip = visitorIp(request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip"));
    const now = Date.now();
    if (countedRecently(`${ip}|${path}`, now)) return notCounted("repeat");

    // A server on this computer shares the live sheet, so its page views stay out of the log. The visitor's address
    // gives it away: Next fills in x-forwarded-for from the connection when nothing in front of the server has. The
    // host name in request.nextUrl can't be used for this, because Next puts "localhost" there on the live server too.
    if (process.env.NODE_ENV !== "production" || isLocalAddress(ip)) return notCounted("local");

    if (tooManyWrites(now)) return notCounted("busy");

    // CloudFront's viewer headers give the location for nearly every person, so no outside lookup is needed.
    await trackVisit({
      ip,
      userAgent,
      device: parseUserAgent(userAgent).summary,
      path,
      referrer: cleanReferrer(body.referrer),
      city: cleanText(request.headers.get("cloudfront-viewer-city"), 80),
      state: cleanText(
        request.headers.get("cloudfront-viewer-country-region-name") || request.headers.get("cloudfront-viewer-country-region"),
        80,
      ),
      country: cleanText(
        request.headers.get("cloudfront-viewer-country-name") || request.headers.get("cloudfront-viewer-country"),
        80,
      ),
    });

    return NextResponse.json({ success: true, counted: true });
  } catch (error) {
    console.error("Error in track-visitor route:", error);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
