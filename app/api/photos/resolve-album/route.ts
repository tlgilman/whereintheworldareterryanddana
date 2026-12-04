import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/options";
import { extractAlbumPhotos } from "@/lib/google-photos-album";

export async function GET(request: NextRequest) {
  // The server fetches the link it is given, for the add-photo dialog. Only admins add albums, so only admins may
  // use this.
  const session = await getServerSession(authOptions).catch(() => null);
  if (!session || session.user?.role !== "admin") {
    return NextResponse.json({ error: "Only admins can add photos." }, { status: 401 });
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
