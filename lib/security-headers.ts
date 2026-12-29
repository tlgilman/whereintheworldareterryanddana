// Response headers for every page, API answer and static file.
// next.config.ts sends them with what the Next server answers. customHttp.yml must list the same
// names and values, because Amplify serves public/ and /_next/static from storage and never runs
// next.config.ts for those files.
//
// The Content-Security-Policy allows what this site actually loads:
// - inline scripts and styles, because the home page, the games and Next.js itself use them
// - fonts and pictures from this site, data: URLs (the games' thumbnails, the home page's subset font)
//   and blob: URLs (the globe and the games' save files)
// - any https picture, because admins may add a photo by its https address
// - the weather lookup on the home page (api.open-meteo.com)
// It still blocks scripts, frames and form posts aimed at other sites, plugins, and a rewritten <base>.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "frame-src 'none'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://api.open-meteo.com",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join("; ");

export const SECURITY_HEADERS: { key: string; value: string }[] = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];
