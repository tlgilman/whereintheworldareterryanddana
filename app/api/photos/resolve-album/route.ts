import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/options";
import { extractAlbumPhotos } from "@/lib/google-photos-album";

export async function GET(request: NextRequest) {
  // The server fetches the link it is given, so only signed-in people may use this: the same rule as adding an album.
  const session = await getServerSession(authOptions).catch(() => null);
  if (!session?.user) {
    return NextResponse.json({ error: "Please sign in to add photos." }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const targetUrl = searchParams.get("url");

    if (!targetUrl) {
      return NextResponse.json({ error: "URL parameter is required" }, { status: 400 });
    }

    const result = await extractAlbumPhotos(targetUrl);
    return NextResponse.json(result);
  } catch (error: unknown) {
    console.error("Error resolving Google Photos album:", error);
    const msg = error instanceof Error ? error.message : "Failed to resolve album link";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
