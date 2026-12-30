import { getPhotosAndAlbums } from "@/lib/google-sheets";
import { getAlbumPhotosCached } from "@/lib/google-photos-album";
import type { Photo } from "@/app/types/Photo";

export type PhotoList = {
  photos: Photo[];
  /** False when a saved album could not be read. That list must not be cached for long. */
  complete: boolean;
};

/** The public photo list: sheet photos, then pictures from each saved Google Photos album. */
export async function loadPhotoList(): Promise<PhotoList> {
  const { photos, albums } = await getPhotosAndAlbums();
  let complete = true;

  const albumSets = await Promise.all(
    albums.map(async (album) => {
      try {
        // Kept for 10 minutes, so visitors' page loads don't each fetch the album from Google again.
        const result = await getAlbumPhotosCached(album.albumUrl);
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
