import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/session";
import { fetchGooglePhotosPage, isGoogleImageUrl, isGooglePhotosShareLink, readGooglePhotosHtml } from "@/lib/google-photos-album";

function cleanGoogleCdnUrl(url: string): string {
  if (isGoogleImageUrl(url)) {
    // Replace crop parameters (e.g. =w1200-h630-p) with =s0 for original full resolution
    return url.replace(/=[ws]\d+(-h\d+)?.*$/i, "=s0");
  }
  return url;
}

export async function GET(request: NextRequest) {
  // The server fetches Google Photos links it is given, for the add-photo dialog. Only admins add photos, so only
  // admins may use this.
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: "Only admins can add photos." }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const targetUrl = searchParams.get("url");

    if (!targetUrl) {
      return NextResponse.json({ error: "URL parameter is required" }, { status: 400 });
    }

    let cleanUrl = targetUrl.trim().replace(/[?&]authuser=\d+/g, "");
    cleanUrl = cleanGoogleCdnUrl(cleanUrl);

    // If it's a Google Photos app shortlink or share link
    if (isGooglePhotosShareLink(cleanUrl)) {
      // Its redirects are followed only while they stay on Google Photos.
      const response = await fetchGooglePhotosPage(cleanUrl);

      const html = await readGooglePhotosHtml(response);

      // Extract og:image content. It is kept only if it is on a Google image server (lib/google-photos-album.ts).
      const ogMatch =
        html.match(/<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/i) ||
        html.match(/<meta\s+content=["']([^"']+)["']\s+property=["']og:image["']/i) ||
        html.match(/<meta\s+name=["']twitter:image["']\s+content=["']([^"']+)["']/i);

      if (ogMatch && ogMatch[1] && isGoogleImageUrl(ogMatch[1])) {
        const fullResUrl = cleanGoogleCdnUrl(ogMatch[1]);
        return NextResponse.json({ resolvedUrl: fullResUrl, originalUrl: targetUrl });
      }
    }

    return NextResponse.json({ resolvedUrl: cleanUrl, originalUrl: targetUrl });
  } catch (error) {
    console.error("Error resolving photo link:", error);
    return NextResponse.json({ error: "Failed to resolve photo link" }, { status: 500 });
  }
}
