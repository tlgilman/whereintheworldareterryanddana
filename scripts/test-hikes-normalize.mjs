// Unit checks for the public hike normalizer. site-trial is not in this checkout.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const hikes = await import(pathToFileURL(join(root, "lib/hikes.ts")).href);
const permits = await import(pathToFileURL(join(root, "lib/hike-permits.ts")).href);

const { normalizeHike, readPublicHikes, permitNeeded, permitBadge, optionalNumber, HIKE_PUBLIC_VERSION } = hikes;
const { windowsForHike } = permits;

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok  ${name}`);
}

check("old-shape hike without permit fields still normalizes", () => {
  const hike = normalizeHike({
    id: "hurricane-wave",
    name: "The Wave (Coyote Buttes North)",
    stop: "Hurricane, UT",
    bestMonths: ["2027-04"],
    status: "planned",
  });
  assert.equal(hike.permitType, "");
  assert.deepEqual(hike.permitIds, []);
  assert.equal(hike.area, "");
  assert.equal(permitNeeded(hike), false);
  assert.equal(permitBadge({ id: "hurricane-wave", name: "The Wave" }), "");
  assert.deepEqual(windowsForHike(undefined, ["2027-04"]), []);
});

check("missing arrays become empty and unknown status becomes idea", () => {
  const hike = normalizeHike({ id: "slc-ensign", name: "Ensign Peak", status: "maybe" });
  assert.deepEqual(hike.bestMonths, []);
  assert.deepEqual(hike.permitIds, []);
  assert.equal(hike.status, "idea");
  assert.equal(hike.dogs, false);
});

check("invalid permitType becomes empty and NaN numbers are dropped", () => {
  const hike = normalizeHike({
    id: "slc-ensign",
    name: "Ensign Peak",
    permitType: "lottery-ish",
    lat: Number.NaN,
    lng: -111.89,
  });
  assert.equal(hike.permitType, "");
  assert.equal(hike.lat, undefined);
  assert.equal(hike.lng, -111.89);
  assert.equal(optionalNumber(Number.NaN), undefined);
  assert.equal(optionalNumber(undefined), undefined);
});

check("entries without a valid id or name are dropped", () => {
  assert.equal(normalizeHike({ id: "BAD ID", name: "Nope" }), null);
  assert.equal(normalizeHike({ id: "ok-id", name: "" }), null);
  assert.equal(normalizeHike(null), null);
});

check("malformed top-level payload is an empty list", () => {
  assert.deepEqual(readPublicHikes(null), { hikes: [], version: null, malformed: true });
  assert.deepEqual(readPublicHikes("nope"), { hikes: [], version: null, malformed: true });
  assert.deepEqual(readPublicHikes({ error: "Failed to fetch hikes" }), { hikes: [], version: null, malformed: true });
  const old = readPublicHikes({
    hikes: [{ id: "hurricane-wave", name: "The Wave" }, { id: "??", name: "skip" }],
  });
  assert.equal(old.malformed, false);
  assert.equal(old.version, null);
  assert.equal(old.hikes.length, 1);
  assert.equal(old.hikes[0].id, "hurricane-wave");
});

check("current version constant is 2", () => {
  assert.equal(HIKE_PUBLIC_VERSION, 2);
  const current = readPublicHikes({ version: 2, hikes: [{ id: "slc-ensign", name: "Ensign Peak" }] });
  assert.equal(current.version, 2);
  assert.equal(current.malformed, false);
});

check("helpers tolerate a hike that still lacks permitIds", () => {
  const raw = { permitLink: "https://www.recreation.gov/permits/274309", permitDeadlineNotes: "Apply in December." };
  assert.equal(permitNeeded(raw), true);
  assert.equal(permitBadge(raw), "permit");
  assert.equal(windowsForHike(undefined, undefined).length, 0);
});

console.log(`${passed} passed`);
