import { NextRequest, NextResponse } from "next/server";
import { deletePhoto } from "@/lib/google-sheets";
import { Photo } from "@/app/types/Photo";
import { loadPhotoList } from "@/lib/photo-list";
import { getAdminSession, getSignedInSession } from "@/lib/session";

// "uploadedBy" is the email address of whoever added a photo. This list is public (the home page reads it),
// so the address goes only to people who are signed in. Everyone else gets the same list with it left empty.
// Signed-out visitors use /api/photos/public, which can be cached. This route stays uncached so a signed-in
// admin sees an add or a delete at once.

/** Is whoever is asking signed in? If that cannot be worked out, the answer is no. */
async function isSignedIn(): Promise<boolean> {
  return Boolean(await getSignedInSession());
}

/** The list as this visitor may see it. Makes copies: the rows it is given are shared with every other request. */
function photosFor(signedIn: boolean, photos: Photo[]) {
  const list = signedIn ? photos : photos.map((photo) => ({ ...photo, uploadedBy: "" }));
  // The answer depends on who is asking, so nothing between here and the browser may keep a copy to hand to someone else.
  return NextResponse.json(list, { headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const locationFilter = searchParams.get("location");
    const countryFilter = searchParams.get("country");

    const [signedIn, loaded] = await Promise.all([isSignedIn(), loadPhotoList()]);
    let filteredPhotos = loaded.photos;

    if (locationFilter) {
      filteredPhotos = filteredPhotos.filter(
        (p) => p.location.toLowerCase() === locationFilter.toLowerCase()
      );
    }

    if (countryFilter) {
      filteredPhotos = filteredPhotos.filter(
        (p) => p.country.toLowerCase() === countryFilter.toLowerCase()
      );
    }

    return photosFor(signedIn, filteredPhotos);
  } catch (error) {
    console.error("Error fetching photos:", error);
    return NextResponse.json(
      { error: "Failed to fetch photos" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    // Only admins delete photos.
    if (!(await getAdminSession())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Photo ID is required" }, { status: 400 });
    }

    const success = await deletePhoto(id);

    if (!success) {
      return NextResponse.json({ error: "Photo not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Photo deleted successfully" });
  } catch (error) {
    console.error("Error deleting photo:", error);
    return NextResponse.json(
      { error: "Failed to delete photo" },
      { status: 500 }
    );
  }
}
