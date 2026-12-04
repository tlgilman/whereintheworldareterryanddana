import { parseUserAgent } from './user-agent-parser';

// Rules for the visit log: what the tracker (app/api/track-visitor) counts and stores, and how the admin
// Visitors page reads rows back.

export interface VisitorData {
  ip: string;
  userAgent: string;
  device?: string;
  path?: string;
  referrer?: string;
  city?: string;
  state?: string;
  country?: string;
  isp?: string;
  timestamp?: string;
  bot?: boolean;
}

// Crawlers that run the site's JavaScript would otherwise be logged as visits; Google's alone made up a quarter
// of the log by late 2026. Every real browser's user agent starts with "Mozilla/"; scripts' don't.
const BOT_USER_AGENT =
  /bot[-/;)]|\+https?:|crawl|spider|slurp|headless|lighthouse|pagespeed|gtmetrix|pingdom|googleother|google-inspectiontool|google-read-aloud|bingpreview|phantomjs|selenium|puppeteer|playwright/i;

export const isBot = (userAgent: string | null | undefined): boolean =>
  !userAgent || !userAgent.startsWith('Mozilla/') || BOT_USER_AGENT.test(userAgent);

// On Amplify, X-Forwarded-For reads "<visitor>, <CloudFront>": CloudFront adds the address it saw, then its own
// (every row from before August 2026, which kept the whole list, shows exactly that). Whatever a browser puts in
// the header lands in front of those two, so the visitor is the second address from the end, not the first.
export const visitorIp = (forwardedFor: string | null | undefined): string => {
  const hops = (forwardedFor || '').split(',').map((hop) => hop.trim()).filter(Boolean);
  const ip = hops.length >= 2 ? hops[hops.length - 2] : hops[0] || '';
  return /^[0-9a-f:.]{2,45}$/i.test(ip) && /[.:]/.test(ip) ? ip : 'unknown';
};

// A server on this computer (next dev or next start) sees loopback or private addresses; real visitors never do.
export const isLocalAddress = (ip: string): boolean =>
  /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|::ffff:(127|10|192\.168)\.|f[cd][0-9a-f]{2}:|fe80:)/i.test(ip);

// Pages only, without the query string: "/", "/map", "/games/01-adventureland.html". Anything else, such as a
// sitemap a scraper asked for or text typed into the request, isn't logged.
export const cleanPath = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const path = value.split(/[?#]/)[0];
  if (!/^\/[\w\-.~/]{0,120}$/.test(path) || path.includes('//') || path.includes('..')) return null;
  if (/\.\w+$/.test(path) && !path.endsWith('.html')) return null;
  return path;
};

// Where the visitor came from, without its query string, which can carry search terms or tracking ids.
export const cleanReferrer = (value: unknown): string => {
  if (typeof value !== 'string' || !value) return '';
  try {
    const url = new URL(value);
    if (url.protocol === 'android-app:') return `android-app://${url.host}`.slice(0, 200);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return `${url.origin}${url.pathname}`.slice(0, 200);
  } catch {
    return '';
  }
};

// A header value without control characters, cut to `max` characters.
export const cleanText = (value: string | null | undefined, max: number): string =>
  (value || '').replace(/\p{Cc}/gu, '').trim().slice(0, max);

// Rows written before 2026-08-01 used the columns timestamp, ip, userAgent, location. That day the header row was
// rewritten in place, so in those rows the browser string sits under "device", 'Unknown' or nothing under "city",
// and the ip cell holds the whole forwarded-for list. They're read here as what they are; the sheet is left alone.
export const readVisitorRow = (get: (column: string) => string | undefined): VisitorData => {
  let userAgent = get('userAgent') || '';
  let device = get('device') || '';
  let city = get('city') || '';
  if (!userAgent && /^([\w.-]+\/\S|unknown$)/.test(device)) {
    userAgent = device;
    device = parseUserAgent(userAgent).summary;
    if (city === 'Unknown') city = '';
  }
  return {
    timestamp: get('timestamp'),
    ip: visitorIp(get('ip')),
    device,
    city,
    state: get('state') || '',
    country: get('country') || '',
    isp: get('isp') || '',
    path: get('path') || '',
    referrer: get('referrer') || '',
    userAgent,
    bot: isBot(userAgent),
  };
};
