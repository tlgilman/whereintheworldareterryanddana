import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sent with everything the server answers:
  // - nosniff: browsers use the file type the server states instead of guessing one.
  // - X-Frame-Options: no other site can show these pages inside a frame, so the sign-in and change-password pages
  //   can't be dressed up as something else. Nothing here frames its own pages either.
  // - Referrer-Policy: other sites learn only that a visitor came from this site, not which page.
  // - Strict-Transport-Security: browsers that have been here once use https only, for a year.
  // There is no Content-Security-Policy yet: one strict enough to matter needs trying against the games and the
  // home page's fonts first.
  // On Amplify this rule reaches only what the Next server answers. The files Amplify serves straight from its
  // storage (public/ and /_next/static) get the same four from customHttp.yml, so keep the two lists the same.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
  // The new site was first published as a preview at these addresses. It is the front door now
  // (app/route.ts), so anyone holding an old link is sent there. Its files still live in public/preview.
  async redirects() {
    return [
      { source: "/preview", destination: "/", permanent: false },
      { source: "/preview/index.html", destination: "/", permanent: false },
      // The previous site has been retired; old links to it land on the front door.
      { source: "/previous", destination: "/", permanent: true },
    ];
  },
  // The TRS-80 games are static files in public/games, so they answer only to
  // their own filenames: Next serves no directory index. /games is the address
  // people type and link to, so it is rewritten rather than redirected, which
  // keeps that address in the bar instead of exposing index.html.
  async rewrites() {
    return [
      { source: "/games", destination: "/games/index.html" },
    ];
  },
};

export default nextConfig;
