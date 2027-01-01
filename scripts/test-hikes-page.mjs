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
      dogs: false,
      dogNotes: "No dogs.",
      description: "An easy walk.",
      status: "idea",
      trailheadLat: 40.7806,
      trailheadLon: -111.8882,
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

  // Pin colors follow difficulty. The Wave is strenuous, Ensign Peak is easy.
  if (payload === OLD_SHAPE) {
    const pins = await waitFor(async () => {
      const result = await send("Runtime.evaluate", {
        expression: `(() => {
          const pins = [...document.querySelectorAll(".hike-pin")].map((node) => ({
            text: (node.textContent || "").trim(),
            tier: node.getAttribute("data-difficulty") || "",
            background: getComputedStyle(node).backgroundColor,
            color: getComputedStyle(node).color,
          }));
          return pins.length ? pins : null;
        })()`,
        returnByValue: true,
      });
      return result.result.value;
    }, `difficulty pins for ${path}`);
    const wave = pins.find((pin) => pin.text === "P");
    const ensign = pins.find((pin) => pin.text === "H");
    const badges = await send("Runtime.evaluate", {
      expression: `(() => {
        const pins = [...document.querySelectorAll(".hike-pin")];
        const wavePin = pins.find((pin) => (pin.childNodes[0]?.textContent || pin.textContent || "").trim().startsWith("P"));
        const ensignPin = pins.find((pin) => (pin.childNodes[0]?.textContent || pin.textContent || "").trim().startsWith("H"));
        return {
          wave: Boolean(wavePin?.querySelector(".hike-dog")),
          ensign: Boolean(ensignPin?.querySelector(".hike-dog")),
          waveLabel: wavePin?.getAttribute("aria-label") || "",
          ensignLabel: ensignPin?.getAttribute("aria-label") || "",
        };
      })()`,
      returnByValue: true,
    });
    const dogPins = badges.result.value;
    if (!dogPins?.wave) throw new Error("dog-friendly Wave pin is missing the paw badge");
    if (dogPins.ensign) throw new Error("no-dogs Ensign Peak pin should not have a paw badge");
    if (!/dogs allowed/i.test(dogPins.waveLabel)) throw new Error(`Wave pin label missing dogs allowed: ${dogPins.waveLabel}`);
    if (!/no dogs/i.test(dogPins.ensignLabel)) throw new Error(`Ensign pin label missing no dogs: ${dogPins.ensignLabel}`);
    console.log(`ok  ${path}: dog badge follows the Dogs OK rule`);
    if (!wave || wave.tier !== "hard" || wave.background !== "rgb(249, 115, 22)" || wave.color !== "rgb(17, 17, 17)") {
      throw new Error(`strenuous permit pin was not orange with dark text: ${JSON.stringify(wave)}`);
    }
    if (!ensign || ensign.tier !== "easy" || ensign.background !== "rgb(22, 101, 52)" || ensign.color !== "rgb(255, 255, 255)") {
      throw new Error(`easy hike pin was not green with white text: ${JSON.stringify(ensign)}`);
    }
    console.log(`ok  ${path}: map pins use the difficulty colors`);
  }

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

async function mapState(send) {
  const result = await send("Runtime.evaluate", {
    expression: `(() => {
      const map = document.querySelector(".leaflet-container");
      if (!map) return null;
      const rect = map.getBoundingClientRect();
      return {
        zoom: Number(map.dataset.zoom),
        lat: Number(map.dataset.lat),
        lng: Number(map.dataset.lng),
        x: rect.x + rect.width / 2,
        y: rect.y + rect.height / 2,
        scrollY: window.scrollY,
        hint: document.body.innerText.includes("Use two fingers to move the map"),
        gate: document.body.innerText.includes("Tap to move the map"),
      };
    })()`,
    returnByValue: true,
  });
  return result.result.value;
}

async function openMapPage(cdp, { touch }) {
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
      if (url.includes("/api/travel-data") || url.includes("/api/auth/session")) {
        await send("Fetch.fulfillRequest", {
          requestId,
          responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "application/json" }],
          body: Buffer.from(url.includes("/api/travel-data") ? "[]" : "{}").toString("base64"),
        });
        return;
      }
      if (url.includes("/api/hikes/public")) {
        await send("Fetch.fulfillRequest", {
          requestId,
          responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "application/json" }],
          body: Buffer.from(JSON.stringify({ version: 3, ...OLD_SHAPE })).toString("base64"),
        });
        return;
      }
      await send("Fetch.continueRequest", { requestId });
    } catch {
      // The page may already have been closed.
    }
  });
  if (touch) {
    await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        const original = window.matchMedia.bind(window);
        window.matchMedia = (query) => {
          if (String(query).includes("pointer: coarse") || String(query).includes("hover: none")) {
            return { matches: true, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, onchange: null, dispatchEvent() { return false; } };
          }
          if (String(query).includes("pointer: fine")) {
            return { matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, onchange: null, dispatchEvent() { return false; } };
          }
          return original(query);
        };
      })();`,
    });
  } else {
    await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  }
  await send("Page.navigate", { url: `${BASE}/hikes` });
  await waitFor(async () => {
    const state = await mapState(send);
    return state && Number.isFinite(state.zoom) ? state : null;
  }, "hikes map");
  await send("Runtime.evaluate", {
    expression: `document.querySelector(".leaflet-container")?.scrollIntoView({ block: "center" })`,
  });
  await sleep(800);
  return { targetId, send };
}

async function checkMapGestures(cdp) {
  const desktop = await openMapPage(cdp, { touch: false });
  const before = await mapState(desktop.send);
  if (before.gate) throw new Error("desktop map still shows the tap gate");
  await desktop.send("Input.dispatchMouseEvent", { type: "mousePressed", x: before.x, y: before.y, button: "left", buttons: 1, clickCount: 1 });
  await desktop.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: before.x + 40, y: before.y + 20, button: "left", buttons: 1 });
  await desktop.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: before.x + 90, y: before.y + 50, button: "left", buttons: 1 });
  await desktop.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: before.x + 90, y: before.y + 50, button: "left", buttons: 0, clickCount: 1 });
  await sleep(300);
  const dragged = await mapState(desktop.send);
  if (dragged.lat === before.lat && dragged.lng === before.lng) {
    throw new Error(`mouse drag did not move the map: ${JSON.stringify({ before, dragged })}`);
  }

  await desktop.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: dragged.x, y: dragged.y, deltaX: 0, deltaY: -240 });
  await sleep(400);
  const wheeled = await mapState(desktop.send);
  if (!(wheeled.zoom > dragged.zoom)) throw new Error(`wheel did not zoom in: ${dragged.zoom} -> ${wheeled.zoom}`);

  await desktop.send("Input.dispatchMouseEvent", { type: "mousePressed", x: wheeled.x, y: wheeled.y, button: "left", clickCount: 2 });
  await desktop.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: wheeled.x, y: wheeled.y, button: "left", clickCount: 2 });
  await sleep(400);
  const doubled = await mapState(desktop.send);
  if (!(doubled.zoom > wheeled.zoom)) throw new Error(`double-click did not zoom in: ${wheeled.zoom} -> ${doubled.zoom}`);

  await desktop.send("Runtime.evaluate", { expression: `document.querySelector(".leaflet-control-zoom-out")?.click()` });
  await sleep(300);
  const zoomedOut = await mapState(desktop.send);
  if (!(zoomedOut.zoom < doubled.zoom)) throw new Error("zoom-out button did not change the zoom");

  await desktop.send("Runtime.evaluate", { expression: `[...document.querySelectorAll("button")].find((button) => button.textContent.trim() === "Fit all pins")?.click()` });
  await sleep(500);
  const fitted = await mapState(desktop.send);
  if (!Number.isFinite(fitted.zoom)) throw new Error("Fit all pins did not leave a zoom");
  await cdp.send("Target.closeTarget", { targetId: desktop.targetId });
  console.log("ok  desktop map drag, wheel, double-click, zoom buttons, and fit");

  const phone = await openMapPage(cdp, { touch: true });
  const phoneBefore = await mapState(phone.send);
  if (!phoneBefore.hint) throw new Error("phone map is missing the two-finger hint");
  if (phoneBefore.gate) throw new Error("phone map still shows the tap gate");
  await phone.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: phoneBefore.x, y: phoneBefore.y }],
  });
  await phone.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: phoneBefore.x, y: phoneBefore.y - 70 }],
  });
  await phone.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(300);
  const oneFinger = await mapState(phone.send);
  if (oneFinger.lat !== phoneBefore.lat || oneFinger.lng !== phoneBefore.lng) {
    throw new Error("one finger moved the map instead of leaving the page scrollable");
  }
  if (!(oneFinger.scrollY > phoneBefore.scrollY)) {
    throw new Error(`one finger did not scroll the page: ${phoneBefore.scrollY} -> ${oneFinger.scrollY}`);
  }

  await phone.send("Runtime.evaluate", {
    expression: `document.querySelector(".leaflet-container")?.scrollIntoView({ block: "center" })`,
  });
  await sleep(300);
  const pinchAt = await mapState(phone.send);
  await phone.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: pinchAt.x - 30, y: pinchAt.y },
      { x: pinchAt.x + 30, y: pinchAt.y },
    ],
  });
  await phone.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { x: pinchAt.x - 70, y: pinchAt.y },
      { x: pinchAt.x + 70, y: pinchAt.y },
    ],
  });
  await phone.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(300);
  const pinched = await mapState(phone.send);
  if (!(pinched.zoom > pinchAt.zoom)) throw new Error(`two-finger pinch did not zoom: ${pinchAt.zoom} -> ${pinched.zoom}`);
  await cdp.send("Target.closeTarget", { targetId: phone.targetId });
  console.log("ok  phone map keeps one finger for the page and zooms with two fingers");
}

function fitHike(id, stop, name, difficulty, lat, lon, permitType = "") {
  return {
    id,
    stop,
    name,
    area: "",
    link: "",
    difficulty,
    distance: "",
    gain: "",
    drive: "",
    bestMonths: [],
    dogs: false,
    dogNotes: "",
    accessNotes: "",
    permitLink: permitType ? "https://www.nps.gov/glca/planyourvisit/permitsandreservations.htm" : "",
    permitDeadlineNotes: "",
    description: "",
    status: "idea",
    plannedDate: "",
    permitType,
    permitIds: [],
    trailheadLat: lat,
    trailheadLon: lon,
  };
}

const FIT_HIKES = {
  version: 3,
  hikes: [
    fitHike("hurricane-taylor-creek", "Hurricane, UT", "Taylor Creek", "Moderate", 37.4619, -113.1995),
    fitHike("hurricane-west-canyon-road", "Hurricane, UT", "West Canyon Road", "Moderate", 37.1936, -113.6484),
    fitHike("hurricane-red-reef", "Hurricane, UT", "Red Reef Trail", "Easy", 37.2245, -113.4063),
    fitHike("hurricane-wave", "Hurricane, UT", "The Wave", "Strenuous", 37.0191, -112.0249, "lottery"),
    fitHike("hurricane-coyote-gulch", "Hurricane, UT", "Coyote Gulch", "", 37.38568, -111.13264, "permit"),
    fitHike("hurricane-angels-landing", "Hurricane, UT", "Angels Landing", "Strenuous", 37.252, -112.956, "lottery"),
    fitHike("slc-ensign", "Salt Lake City, Utah", "Ensign Peak", "Easy", 40.7806, -111.8882),
  ],
};

async function checkHurricaneFit(cdp) {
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
      let body = "{}";
      if (url.includes("/api/hikes/public")) body = JSON.stringify(FIT_HIKES);
      else if (url.includes("/api/travel-data")) {
        body = JSON.stringify([{ location: "Hurricane, UT", arrivalDate: "2027-04-01", departureDate: "2027-06-30", coordinates: { lat: 37.18, lon: -113.304627 } }]);
      }
      await send("Fetch.fulfillRequest", {
        requestId,
        responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "application/json" }],
        body: Buffer.from(body).toString("base64"),
      });
    } catch {
      // The page may already have been closed.
    }
  });
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `${BASE}/hikes` });
  await waitFor(async () => {
    const result = await send("Runtime.evaluate", {
      expression: `document.querySelectorAll(".leaflet-marker-icon").length > 2`,
      returnByValue: true,
    });
    return result.result.value === true;
  }, "map pins before the Hurricane click");
  // Click while the first fit may still be animating. That used to leave the All stops zoom.
  await send("Runtime.evaluate", {
    expression: `[...document.querySelectorAll("button")].find((button) => button.textContent.trim() === "Hurricane, UT")?.click()`,
  });
  const fitted = await waitFor(async () => {
    const result = await send("Runtime.evaluate", {
      expression: `(() => {
        const map = document.querySelector(".leaflet-container");
        if (!map || !map.dataset.south) return null;
        const pins = ${JSON.stringify(FIT_HIKES.hikes.filter((hike) => hike.stop.startsWith("Hurricane")).map((hike) => [hike.trailheadLat, hike.trailheadLon]))};
        const south = Number(map.dataset.south);
        const west = Number(map.dataset.west);
        const north = Number(map.dataset.north);
        const east = Number(map.dataset.east);
        const zoom = Number(map.dataset.zoom);
        const inside = pins.every(([lat, lon]) => lat >= south && lat <= north && lon >= west && lon <= east);
        return zoom >= 8 && inside ? { zoom, south, west, north, east } : null;
      })()`,
      returnByValue: true,
    });
    return result.result.value;
  }, "Hurricane map fit");
  if (!(fitted.zoom >= 8)) throw new Error(`Hurricane zoom stayed at ${fitted.zoom}`);

  await send("Runtime.evaluate", { expression: `document.querySelector(".leaflet-control-zoom-in")?.click()` });
  await sleep(400);
  await send("Runtime.evaluate", {
    expression: `[...document.querySelectorAll("button")].find((button) => button.textContent.trim() === "Fit all pins")?.click()`,
  });
  const restored = await waitFor(async () => {
    const result = await send("Runtime.evaluate", {
      expression: `(() => {
        const map = document.querySelector(".leaflet-container");
        const zoom = Number(map?.dataset.zoom);
        return zoom >= 8 && Math.abs(zoom - ${fitted.zoom}) < 0.3 ? zoom : null;
      })()`,
      returnByValue: true,
    });
    return result.result.value;
  }, "Fit all pins restored the Hurricane view");
  await cdp.send("Target.closeTarget", { targetId });
  console.log(`ok  Hurricane fit holds zoom ${fitted.zoom} after an early click, and Fit all pins restores ${restored}`);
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
  try {
    await checkMapGestures(cdp);
  } catch (error) {
    failed += 1;
    console.error(`fail  map gestures: ${error.message}`);
  }
  try {
    await checkHurricaneFit(cdp);
  } catch (error) {
    failed += 1;
    console.error(`fail  hurricane fit: ${error.message}`);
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
