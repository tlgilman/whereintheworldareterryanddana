import { NextRequest, NextResponse } from "next/server";
import { getAdminSession, getSignedInSession } from "@/lib/session";
import { getAlbums, addAlbum, deleteAlbum } from "@/lib/google-sheets";
import { extractAlbumPhotos, isGooglePhotosShareLink } from "@/lib/google-photos-album";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const locationParam = searchParams.get("location");
    const countryParam = searchParams.get("country");

    let albums = await getAlbums();

    if (locationParam) {
      albums = albums.filter((a) => a.location.toLowerCase() === locationParam.toLowerCase());
    }

    if (countryParam) {
      albums = albums.filter((a) => a.country.toLowerCase() === countryParam.toLowerCase());
    }

    // "createdBy" is the email address of whoever added an album. This list is public, so the address goes only
    // to people who are signed in. (Copies, not edits: these rows are shared with every other request.)
    if (!(await getSignedInSession())) {
      albums = albums.map((album) => ({ ...album, createdBy: "" }));
    }

    // The answer depends on who is asking, so nothing between here and the browser may keep a copy to hand to someone else.
    return NextResponse.json(albums, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Error fetching albums:", error);
    return NextResponse.json({ error: "Failed to fetch albums" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    // Only admins add albums.
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const albumUrl = typeof body?.albumUrl === "string" ? body.albumUrl.trim() : "";
    const location = typeof body?.location === "string" ? body.location.trim() : "";
    const country = typeof body?.country === "string" ? body.country.trim() : "";
    const title = typeof body?.title === "string" ? body.title.trim() : "";

    if (!albumUrl || !location) {
      return NextResponse.json(
        { error: "Album URL and Location are required" },
        { status: 400 }
      );
    }

    // The public photo list fetches every saved album link, so only a real Google Photos sharing link is kept.
    if (!isGooglePhotosShareLink(albumUrl)) {
      return NextResponse.json(
        { error: "Paste a Google Photos shared album link (https://photos.app.goo.gl/...)." },
        { status: 400 }
      );
    }

    let resolvedTitle = title || "Google Photos Album";
    let photoCount = 0;

    try {
      const albumDetails = await extractAlbumPhotos(albumUrl);
      if (albumDetails.title) resolvedTitle = albumDetails.title;
      photoCount = albumDetails.count;
    } catch (e) {
      console.warn("Could not extract album details upfront:", e);
    }

    const newAlbum = await addAlbum({
      albumUrl,
      location,
      country,
      title: resolvedTitle,
      photoCount: photoCount,
      createdBy: session.user.email || "Terry & Dana",
    });

    return NextResponse.json(newAlbum, { status: 201 });
  } catch (error: unknown) {
    console.error("Error adding album:", error);
    const msg = error instanceof Error ? error.message : "Failed to add album";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    // Only admins delete albums.
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Album ID is required" }, { status: 400 });
    }

    const success = await deleteAlbum(id);
    if (!success) {
      return NextResponse.json({ error: "Album not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Album deleted successfully" });
  } catch (error) {
    console.error("Error deleting album:", error);
    return NextResponse.json({ error: "Failed to delete album" }, { status: 500 });
  }
}
