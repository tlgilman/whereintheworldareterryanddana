import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/options";
import { addPhoto } from "@/lib/google-sheets";
import { isGooglePhotosShareLink } from "@/lib/google-photos-album";

// Adds one photo by its link. Photos are links only: an uploaded file would have to be stored as text in a sheet
// cell, and a cell holds at most 50,000 characters, far less than a photo.

function cleanGoogleCdnUrl(url: string): string {
  if (url.includes("googleusercontent.com") || url.includes("ggpht.com")) {
    // Replace crop parameters (e.g. =w1200-h630-p) with =s0 for original full resolution
    return url.replace(/=[ws]\d+(-h\d+)?.*$/i, "=s0");
  }
  return url;
}

/** A Google Photos sharing link becomes the photo's own image address; any other link is kept as it is. */
async function resolveGooglePhotosUrl(inputUrl: string): Promise<string> {
  let cleanUrl = inputUrl.trim().replace(/[?&]authuser=\d+/g, "");
  cleanUrl = cleanGoogleCdnUrl(cleanUrl);

  // Only a real Google Photos sharing link is fetched, judged by its actual address. A link that merely mentions
  // one (http://10.0.0.1/?photos.app.goo.gl) would otherwise make the server fetch an address of the sender's choosing.
  if (isGooglePhotosShareLink(cleanUrl)) {
    try {
      const response = await fetch(cleanUrl, {
        redirect: "follow",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      });

      const html = await response.text();

      const ogMatch =
        html.match(/<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/i) ||
        html.match(/<meta\s+content=["']([^"']+)["']\s+property=["']og:image["']/i) ||
        html.match(/<meta\s+name=["']twitter:image["']\s+content=["']([^"']+)["']/i);

      if (ogMatch && ogMatch[1]) {
        return cleanGoogleCdnUrl(ogMatch[1]);
      }
    } catch (e) {
      console.error("Error resolving Google Photos link:", e);
    }
  }

  return cleanUrl;
}

/** Photos are shown as images and linked to, so only an ordinary https address is kept (no data: or javascript:). */
function isHttpsLink(link: string): boolean {
  try {
    return new URL(link).protocol === "https:";
  } catch {
    return false;
  }
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export async function POST(request: NextRequest) {
  try {
    // Only admins add photos.
    const session = await getServerSession(authOptions);
    if (!session || session.user?.role !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!(request.headers.get("content-type") || "").includes("application/json")) {
      return NextResponse.json({ error: "Send the photo as a link." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const location = text(body?.location);
    const country = text(body?.country);
    const caption = text(body?.caption);
    const rawUrl = text(body?.url);
    const source = body?.source === "external_url" ? "external_url" : "google_photos";

    if (!rawUrl) {
      return NextResponse.json({ error: "Photo URL is required" }, { status: 400 });
    }

    if (!location) {
      return NextResponse.json({ error: "Location is required" }, { status: 400 });
    }

    const url = await resolveGooglePhotosUrl(rawUrl);
    if (!isHttpsLink(url)) {
      return NextResponse.json(
        { error: "Use a Google Photos link or an image link that starts with https://." },
        { status: 400 }
      );
    }

    // Save to Google Sheets
    const newPhoto = await addPhoto({
      location,
      country,
      url,
      source,
      caption,
      uploadedBy: session.user.email || "Terry & Dana",
    });

    return NextResponse.json(newPhoto, { status: 201 });
  } catch (error) {
    console.error("Error uploading photo:", error);
    return NextResponse.json(
      { error: "Failed to upload photo" },
      { status: 500 }
    );
  }
}
