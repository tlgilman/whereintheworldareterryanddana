interface ExtractedAlbumResult {
  title: string;
  count: number;
  photos: string[];
  albumUrl: string;
}

/**
 * Whether a link is a Google Photos sharing link, judged by its real address. The server fetches these
 * links, so a link that merely mentions one of these addresses somewhere (for example
 * http://10.0.0.1/?photos.app.goo.gl) must not pass.
 */
export function isGooglePhotosShareLink(link: string): boolean {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  switch (url.hostname) {
    case "photos.app.goo.gl":
      return true;
    case "goo.gl":
      return url.pathname.startsWith("/photos/");
    case "photos.google.com":
      return url.pathname.startsWith("/share/") || url.pathname.startsWith("/album/");
    default:
      return false;
  }
}

/**
 * Whether an image address is on Google's photo servers (googleusercontent.com or ggpht.com), judged by its real
 * host. An image address read out of a fetched Google Photos page is kept only if it passes: every visitor's browser
 * loads the photos the site lists, so they must not come from wherever a page happened to point.
 */
export function isGoogleImageUrl(link: string): boolean {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  return ["googleusercontent.com", "ggpht.com"].some(
    (domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`)
  );
}

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const MAX_REDIRECTS = 5;
const FETCH_TIMEOUT_MS = 10_000;
// Shared album pages are large, but a response bigger than this is not a page this site should read into memory.
const MAX_PAGE_BYTES = 8 * 1024 * 1024;

/** The HTML of a Google Photos page, refused if it is larger than MAX_PAGE_BYTES. */
export async function readGooglePhotosHtml(response: Response): Promise<string> {
  const declared = Number(response.headers.get("content-length") || "0");
  if (declared > MAX_PAGE_BYTES) {
    throw new Error("The Google Photos page is too large.");
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > MAX_PAGE_BYTES) {
    throw new Error("The Google Photos page is too large.");
  }
  return buffer.toString("utf8");
}

/**
 * Fetches a Google Photos sharing link. Redirects are followed one at a time, and only while the next address is
 * itself a Google Photos sharing link, so the server never fetches an address anywhere else. (A share link answers
 * with one redirect, from photos.app.goo.gl to photos.google.com/share/.)
 */
export async function fetchGooglePhotosPage(link: string): Promise<Response> {
  let url = link;
  for (let redirects = 0; ; redirects++) {
    if (!isGooglePhotosShareLink(url)) {
      throw new Error(redirects === 0 ? "Invalid Google Photos link." : "The link redirected away from Google Photos.");
    }
    const response = await fetch(url, {
      redirect: "manual",
      headers: { "User-Agent": BROWSER_USER_AGENT },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status > 399 || !location) return response;
    await response.body?.cancel().catch(() => {});
    if (redirects === MAX_REDIRECTS) throw new Error("The link redirected too many times.");
    url = new URL(location, url).toString();
  }
}

export async function extractAlbumPhotos(albumUrl: string): Promise<ExtractedAlbumResult> {
  const cleanUrl = albumUrl.trim().replace(/[?&]authuser=\d+/g, "");

  if (!isGooglePhotosShareLink(cleanUrl)) {
    throw new Error("Invalid Google Photos album link.");
  }

  const response = await fetchGooglePhotosPage(cleanUrl);

  if (!response.ok) {
    throw new Error(`Failed to fetch Google Photos album (HTTP ${response.status})`);
  }

  const html = await readGooglePhotosHtml(response);

  // Extract Album Title if present
  let title = "Google Photos Album";
  const titleMatch =
    html.match(/<meta\s+property=["']og:title["']\s+content=["']([^"']+)["']/i) ||
    html.match(/<meta\s+content=["']([^"']+)["']\s+property=["']og:title["']/i);

  if (titleMatch && titleMatch[1]) {
    title = titleMatch[1].replace(/ - Google Photos$/i, "").trim();
  }

  // Extract all Google Photos CDN image URLs (lh3.googleusercontent.com/pw/... or /drive-viewer/...)
  // Google Photos embeds high-res CDN URLs in JavaScript data arrays on the shared page
  const cdnRegex = /"(https:\/\/[a-z0-9\-]+\.googleusercontent\.com\/pw\/[A-Za-z0-9\-_]+)"/g;
  const matches = new Set<string>();

  let match;
  while ((match = cdnRegex.exec(html)) !== null) {
    if (match[1]) {
      // Append =s0 to ensure 100% full original uncropped resolution
      const fullResUrl = `${match[1]}=s0`;
      matches.add(fullResUrl);
    }
  }

  // Fallback regex for secondary Googleusercontent CDN structures
  if (matches.size === 0) {
    const fallbackRegex = /"(https:\/\/[a-z0-9\-]+\.googleusercontent\.com\/[A-Za-z0-9\-_=]{40,})"/g;
    while ((match = fallbackRegex.exec(html)) !== null) {
      if (match[1] && !match[1].includes("/proxy/") && !match[1].includes("/avatar/")) {
        const cleanCdn = match[1].replace(/=[ws]\d+(-h\d+)?.*$/i, "") + "=s0";
        matches.add(cleanCdn);
      }
    }
  }

  // Also check og:image meta tag if set, as long as it names a Google image server like the matches above.
  const ogMatch =
    html.match(/<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/i) ||
    html.match(/<meta\s+content=["']([^"']+)["']\s+property=["']og:image["']/i);

  if (ogMatch && ogMatch[1] && matches.size === 0 && isGoogleImageUrl(ogMatch[1])) {
    const ogClean = ogMatch[1].replace(/=[ws]\d+(-h\d+)?.*$/i, "") + "=s0";
    matches.add(ogClean);
  }

  const photosList = Array.from(matches);

  return {
    title,
    count: photosList.length,
    photos: photosList,
    albumUrl: cleanUrl,
  };
}

const ALBUM_CACHE_MS = 10 * 60 * 1000;
const FAILED_ALBUM_RETRY_MS = 2 * 60 * 1000;
const albumCache = new Map<string, { expires: number; result: Promise<ExtractedAlbumResult> }>();

/**
 * extractAlbumPhotos for the public photo list, which every visitor's page asks for. Each album's pictures are kept
 * for 10 minutes instead of being fetched from Google on every request, and requests that arrive while a fetch is
 * running share it. After a failed fetch, the next try waits 2 minutes.
 */
export function getAlbumPhotosCached(albumUrl: string): Promise<ExtractedAlbumResult> {
  const now = Date.now();
  for (const [key, entry] of albumCache) {
    if (entry.expires <= now) albumCache.delete(key);
  }

  const cached = albumCache.get(albumUrl);
  if (cached) return cached.result;

  const entry = { expires: now + ALBUM_CACHE_MS, result: extractAlbumPhotos(albumUrl) };
  albumCache.set(albumUrl, entry);
  entry.result.catch(() => {
    entry.expires = Math.min(entry.expires, Date.now() + FAILED_ALBUM_RETRY_MS);
  });
  return entry.result;
}
