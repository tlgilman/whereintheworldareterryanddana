// Headless Chrome checks for /hikes. Intercepts /api/hikes/public so an old
// cached shape, a partial hike, garbage JSON, and throwing localStorage can be
// tried without waiting on CloudFront. site-trial is not in this checkout.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.HIKES_TEST_BASE || "http://127.0.0.1:3010";
const CHROME = process.env.CHROME_PATH || "google-chrome";

const OLD_SHAPE = {
  hikes: [
    {
      id: "hurricane-wave",
      stop: "Hurricane, UT",
      name: "The Wave (Coyote Buttes North)",
      area: "Coyote Buttes North",
      link: "https://www.blm.gov/programs/recreation/permits-and-passes/lotteries-and-permit-systems/arizona/coyote-buttes-north",
      difficulty: "Strenuous",
      distance: "6.4 mi round trip",
      gain: "",
      drive: "about 2 hr 30 min",
      bestMonths: ["2027-04", "2027-05", "2027-06"],
      dogs: true,
      dogNotes: "Dogs are allowed if they are included on the permit.",
      accessNotes: "Permit required.",
      permitLink: "https://www.recreation.gov/permits/274309",
      permitDeadlineNotes: "Apply during a calendar month for the month four months ahead.",
      description: "A permit is required.",
      status: "planned",
      plannedDate: "2027-04",
      permitType: "lottery",
      permitIds: ["wave-2027-04"],
      trailheadLat: 37.0191,
      trailheadLon: -112.0249,
    },
    {
      id: "slc-ensign",
      stop: "Salt Lake City, Utah",
      name: "Ensign Peak",
      area: "City foothills",
      difficulty: "Easy",
      bestMonths: ["2027-09"],
      dogs: true,
      description: "An easy walk.",
      status: "idea",
    },
  ],
};

const MISSING_FIELDS = {
  hikes: [
    { id: "hurricane-wave", name: "The Wave (Coyote Buttes North)" },
    { id: "slc-ensign", name: "Ensign Peak", bestMonths: null, dogs: "yes" },
    { name: "No id" },
    { id: "bad id", name: "Bad id" },
  ],
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(fn, label, timeout = 20000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${label}${last ? `: ${last}` : ""}`);
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = [];
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      } else {
        for (const listener of this.listeners) listener(message);
      }
    });
  }

  send(method, params = {}, sessionId) {
    const id = ++this.nextId;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
  }

  on(listener) {
    this.listeners.push(listener);
  }
}

async function launchChrome() {
  const dir = mkdtempSync(join(tmpdir(), "hikes-chrome-"));
  const port = 9223;
  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${dir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  const version = await waitFor(async () => {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`);
    if (!res.ok) return null;
    return res.json();
  }, "Chrome debugger");
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });
  return { chrome, cdp: new Cdp(ws), ws };
}

async function openPage(cdp, { payload, path, breakStorage }) {
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => cdp.send(method, params, sessionId);

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Fetch.enable", {
    patterns: [
      { urlPattern: "*://*/api/hikes/public*", requestStage: "Request" },
      { urlPattern: "*://*/api/travel-data*", requestStage: "Request" },
      { urlPattern: "*://*/api/auth/session*", requestStage: "Request" },
    ],
  });

  cdp.on(async (message) => {
    if (message.sessionId !== sessionId || message.method !== "Fetch.requestPaused") return;
    const { requestId, request } = message.params;
    const url = request.url;
    try {
      if (url.includes("/api/travel-data")) {
        await send("Fetch.fulfillRequest", {
          requestId,
          responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "application/json" }],
          body: Buffer.from("[]").toString("base64"),
        });
        return;
      }
      if (url.includes("/api/auth/session")) {
        await send("Fetch.fulfillRequest", {
          requestId,
          responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "application/json" }],
          body: Buffer.from("{}").toString("base64"),
        });
        return;
      }
      if (url.includes("/api/hikes/public")) {
        const body = typeof payload === "string" ? payload : JSON.stringify(payload);
        await send("Fetch.fulfillRequest", {
          requestId,
          responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "application/json" }],
          body: Buffer.from(body).toString("base64"),
        });
        return;
      }
      await send("Fetch.continueRequest", { requestId });
    } catch {
      // The page may already have been closed.
    }
  });

  if (breakStorage) {
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        const fail = () => { throw new DOMException("The operation is insecure.", "SecurityError"); };
        Object.defineProperty(window, "localStorage", {
          configurable: true,
          get() {
            return { getItem: fail, setItem: fail, removeItem: fail, clear: fail, key: fail, length: 0 };
          },
        });
      })();`,
    });
  } else if (path.includes("star=")) {
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `try { localStorage.setItem("hike-plan", "?from=2027-04-01&to=2027-04-30&star=hurricane-wave"); } catch (e) {}`,
    });
  }

  await send("Page.navigate", { url: `${BASE}${path}` });
  const text = await waitFor(async () => {
    const result = await send("Runtime.evaluate", {
      expression: "document.body ? document.body.innerText : ''",
      returnByValue: true,
    });
    const value = result.result.value || "";
    if (value.includes("Loading hikes")) return null;
    if (value.includes("Hikes") && (value.includes("Trail guide") || value.includes("could not"))) return value;
    return null;
  }, `page text for ${path}`);

  // The map attribution is an off-site link, and it appears after the client map loads.
  await waitFor(async () => {
    const result = await send("Runtime.evaluate", {
      expression: "Boolean(document.querySelector('.leaflet-control-attribution a'))",
      returnByValue: true,
    });
    return result.result.value === true;
  }, `map attribution for ${path}`);

  const readLinks = async () => {
    const linksResult = await send("Runtime.evaluate", {
      expression: `[...document.querySelectorAll("a[href]")].map((anchor) => ({
        href: anchor.href,
        raw: anchor.getAttribute("href") || "",
        target: anchor.getAttribute("target") || "",
        rel: anchor.getAttribute("rel") || "",
        text: (anchor.textContent || "").trim(),
      }))`,
      returnByValue: true,
    });
    return linksResult.result.value || [];
  };

  const links = await readLinks();
  // Popup links exist only while a pin is open.
  await send("Runtime.evaluate", {
    expression: `(() => {
      const pin = [...document.querySelectorAll(".leaflet-marker-icon")].find((node) => node.textContent.trim() === "P" || node.textContent.trim() === "H");
      if (pin) pin.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      return Boolean(pin);
    })()`,
    returnByValue: true,
  });
  await sleep(300);
  links.push(...await readLinks());

  await cdp.send("Target.closeTarget", { targetId });
  return { text, links };
}

function assertExternalLinks(name, links) {
  const pageOrigin = new URL(BASE).origin;
  const offsite = [];
  for (const link of links) {
    let url;
    try {
      url = new URL(link.href);
    } catch {
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    if (url.origin === pageOrigin) {
      if (link.raw.startsWith("#") && link.target === "_blank") {
        throw new Error(`${name}: in-page link ${link.raw} opened a new tab`);
      }
      continue;
    }
    offsite.push(link);
    if (link.target !== "_blank") {
      throw new Error(`${name}: off-site link ${link.href} is missing target=_blank`);
    }
    if (!/\bnoopener\b/.test(link.rel)) {
      throw new Error(`${name}: off-site link ${link.href} is missing rel=noopener`);
    }
  }
  if (offsite.length === 0) {
    throw new Error(`${name}: no off-site links were found`);
  }
  console.log(`ok  ${name}: ${offsite.length} off-site links open in a new tab`);
}

function assertPage(name, text, expect) {
  if (text.includes("Application error: a client-side exception has occurred")) {
    throw new Error(`${name}: Next error screen was shown`);
  }
  if (text.includes("a client-side exception has occurred")) {
    throw new Error(`${name}: client exception text was shown`);
  }
  for (const snippet of expect.present || []) {
    if (!text.includes(snippet)) throw new Error(`${name}: missing "${snippet}"\n${text}`);
  }
  for (const snippet of expect.absent || []) {
    if (text.includes(snippet)) throw new Error(`${name}: unexpected "${snippet}"`);
  }
  console.log(`ok  ${name}`);
}

const { chrome, cdp, ws } = await launchChrome();
let failed = 0;
try {
  const cases = [
    {
      name: "old-shape payload without permitIds or permitType",
      payload: OLD_SHAPE,
      path: "/hikes?from=2027-04-01&to=2027-04-30&star=hurricane-wave",
      expect: { present: ["Hikes", "The Wave", "Trail guide", "Ensign Peak"] },
    },
    {
      name: "payload missing other fields",
      payload: MISSING_FIELDS,
      path: "/hikes",
      expect: { present: ["Hikes", "The Wave", "Ensign Peak", "Trail guide"], absent: ["No id"] },
    },
    {
      name: "garbage payload",
      payload: "not-json-object",
      path: "/hikes",
      expect: { present: ["Hikes", "The hike list could not be loaded."] },
    },
    {
      name: "garbage object payload",
      payload: { error: "Failed to fetch hikes" },
      path: "/hikes",
      expect: { present: ["Hikes", "could not be loaded"] },
    },
    {
      name: "localStorage throwing",
      payload: OLD_SHAPE,
      path: "/hikes",
      breakStorage: true,
      expect: { present: ["Hikes", "The Wave", "Trail guide"] },
    },
  ];

  for (const item of cases) {
    try {
      const page = await openPage(cdp, item);
      assertPage(item.name, page.text, item.expect);
      assertExternalLinks(item.name, page.links);
    } catch (error) {
      failed += 1;
      console.error(`fail  ${item.name}: ${error.message}`);
    }
  }
} finally {
  ws.close();
  chrome.kill("SIGKILL");
}

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("all page checks passed");
