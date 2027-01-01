// Unit checks for the public hike normalizer. site-trial is not in this checkout.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const hikes = await import(pathToFileURL(join(root, "lib/hikes.ts")).href);
const permits = await import(pathToFileURL(join(root, "lib/hike-permits.ts")).href);
const difficulty = await import(pathToFileURL(join(root, "lib/hike-difficulty.ts")).href);

const { normalizeHike, readPublicHikes, permitNeeded, permitBadge, advancePermit, dogsAllowed, optionalNumber, HIKE_PUBLIC_VERSION } = hikes;
const { windowsForHike } = permits;
const { difficultyTier, difficultyStyle } = difficulty;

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

check("current version constant is 3", () => {
  assert.equal(HIKE_PUBLIC_VERSION, 3);
  const current = readPublicHikes({ version: 3, hikes: [{ id: "slc-ensign", name: "Ensign Peak" }] });
  assert.equal(current.version, 3);
  assert.equal(current.malformed, false);
});

check("map and sort numbers are kept in range and bad values become null", () => {
  const missing = normalizeHike({ id: "slc-ensign", name: "Ensign Peak" });
  assert.equal(missing.driveMinutes, null);
  assert.equal(missing.lengthMiles, null);
  assert.equal(missing.trailheadLat, null);
  assert.equal(missing.trailheadLon, null);
  const filled = normalizeHike({
    id: "slc-ensign",
    name: "Ensign Peak",
    driveMinutes: 10,
    lengthMiles: "1.8",
    trailheadLat: 40.76,
    trailheadLon: -111.89,
  });
  assert.equal(filled.driveMinutes, 10);
  assert.equal(filled.lengthMiles, 1.8);
  assert.equal(filled.trailheadLat, 40.76);
  assert.equal(filled.trailheadLon, -111.89);
  const bad = normalizeHike({
    id: "slc-ensign",
    name: "Ensign Peak",
    driveMinutes: Number.NaN,
    lengthMiles: -1,
    trailheadLat: 120,
    trailheadLon: "west",
  });
  assert.equal(bad.driveMinutes, null);
  assert.equal(bad.lengthMiles, null);
  assert.equal(bad.trailheadLat, null);
  assert.equal(bad.trailheadLon, null);
});

check("helpers tolerate a hike that still lacks permitIds", () => {
  const raw = { permitLink: "https://www.recreation.gov/permits/274309", permitDeadlineNotes: "Apply in December." };
  assert.equal(permitNeeded(raw), true);
  assert.equal(permitBadge(raw), "permit");
  assert.equal(windowsForHike(undefined, undefined).length, 0);
});

check("a free self-issued permit is needed but is not an advance permit", () => {
  const raw = {
    permitLink: "https://www.nps.gov/glca/planyourvisit/permitsandreservations.htm",
    permitDeadlineNotes: "Free overnight permit, self-issued at the trailhead.",
  };
  assert.equal(permitNeeded(raw), true);
  assert.equal(permitBadge(raw), "permit");
  assert.equal(advancePermit(raw), false);
  assert.equal(advancePermit({ permitType: "lottery", permitIds: ["wave-2027-04"] }), true);
});

check("difficulty names map to a tier, and a mixed rating takes the harder one", () => {
  assert.equal(difficultyTier("Easy"), "easy");
  assert.equal(difficultyTier("easy"), "easy");
  assert.equal(difficultyTier("Moderate"), "moderate");
  assert.equal(difficultyTier("medium"), "moderate");
  assert.equal(difficultyTier("Strenuous"), "hard");
  assert.equal(difficultyTier("HARD"), "hard");
  assert.equal(difficultyTier("Easy to moderate"), "moderate");
  assert.equal(difficultyTier("Moderate-strenuous"), "hard");
  assert.equal(difficultyTier(""), "unknown");
  assert.equal(difficultyTier("   "), "unknown");
  assert.equal(difficultyTier("Scenic"), "unknown");
  assert.equal(difficultyStyle("Moderate").color, "#111111");
  assert.equal(difficultyStyle("Strenuous").background, "#f97316");
});

check("dogs allowed matches the Dogs OK filter, and blank stays not allowed", () => {
  assert.equal(normalizeHike({ id: "a", name: "A", dogs: "yes" }).dogs, true);
  assert.equal(normalizeHike({ id: "b", name: "B", dogs: "YES" }).dogs, true);
  assert.equal(normalizeHike({ id: "c", name: "C", dogs: true }).dogs, true);
  assert.equal(normalizeHike({ id: "d", name: "D", dogs: "no" }).dogs, false);
  assert.equal(normalizeHike({ id: "e", name: "E", dogs: false }).dogs, false);
  assert.equal(normalizeHike({ id: "f", name: "F", dogs: "" }).dogs, false);
  assert.equal(normalizeHike({ id: "g", name: "G" }).dogs, false);
  assert.equal(dogsAllowed({ dogs: true }), true);
  assert.equal(dogsAllowed({ dogs: false }), false);
  assert.equal(dogsAllowed({}), false);
});

console.log(`${passed} passed`);
