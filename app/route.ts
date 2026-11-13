import page from "./home-page.json";

// The front door of the site is a plain HTML page, not a React page. Its source is preview-src/index.html;
// "npm run build" copies it into home-page.json first (see preview-src/README.md).
//
// The page is sent as plain HTML. It used to be compressed here (Brotli or gzip, with a Content-Encoding
// header), but from Next.js 15.5 on, Next removes Content-Encoding (and Content-Length) from what a route
// returns, so a browser would receive compressed bytes it was never told to decompress. Compression is left
// to the server and the hosting in front of it.
const html = page.html;

export const dynamic = "force-dynamic";

export function GET() {
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // The value Next puts on its own static pages: the hosting keeps a copy close to visitors until the next deployment.
      "cache-control": "s-maxage=31536000",
    },
  });
}
