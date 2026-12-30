import { getAlbums, getPhotos } from "@/lib/google-sheets";
import { getAlbumPhotosCached } from "@/lib/google-photos-album";
import type { Photo } from "@/app/types/Photo";

export type PhotoList = {
  photos: Photo[];
  /** False when the Albums tab or a saved album could not be read, or an album came back with no pictures. */
  complete: boolean;
};

/** The public photo list: sheet photos, then pictures from each saved Google Photos album. */
export async function loadPhotoList(): Promise<PhotoList> {
  // A failure reading Photos still fails the request. A failure reading Albums does not:
  // the single photos are still worth showing, and the public copy must not be cached.
  const photosPromise = getPhotos();
  const albumsPromise = getAlbums().then(
    (albums) => ({ ok: true as const, albums }),
    (err) => {
      console.error("Error fetching albums:", err);
      return { ok: false as const, albums: [] };
    }
  );
  const photos = await photosPromise;
  const albumRead = await albumsPromise;
  if (!albumRead.ok) return { photos, complete: false };

  let complete = true;
  const albumSets = await Promise.all(
    albumRead.albums.map(async (album) => {
      try {
        // Kept for 10 minutes, so visitors' page loads don't each fetch the album from Google again.
        const result = await getAlbumPhotosCached(album.albumUrl);
        // An album page that yields no pictures is not a finished list.
        if (result.photos.length === 0) complete = false;
        return result.photos.map((photoUrl, index) => ({
          id: `album_${album.id}_p${index}`,
          location: album.location,
          country: album.country,
          url: photoUrl,
          source: "google_photos" as const,
          caption: `${album.title} (Google Photos Album)`,
          uploadedBy: album.createdBy || "Terry & Dana",
          uploadedAt: album.createdAt || new Date().toISOString(),
        }));
      } catch (err) {
        complete = false;
        console.error(`Error resolving album ${album.albumUrl}:`, err);
        return [];
      }
    })
  );

  return { photos: [...photos, ...albumSets.flat()], complete };
}

/** The same list with uploader emails removed. */
export function photosWithoutEmails(photos: Photo[]): Photo[] {
  return photos.map((photo) => ({ ...photo, uploadedBy: "" }));
}
