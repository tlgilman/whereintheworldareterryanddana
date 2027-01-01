"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useSession } from "next-auth/react";
import { HIKE_PUBLIC_VERSION, advancePermit, dogsAllowed, isPlanned, permitBadge, permitNeeded, readPublicHikes, type Hike } from "@/lib/hikes";
import { isoDay, monthsBetween, overlaps, planSearch, readPlan, type VisitPlan } from "@/lib/hike-plan";
import { windowState, windowsForHike } from "@/lib/hike-permits";
import { permitRows } from "@/lib/hike-permit-rows";
import { driveLabel, sortHikes, type HomeBase, type SortMode } from "@/lib/hike-sort";
import { DIFFICULTY_LABEL_COLOR, difficultyStyle, difficultyTier } from "@/lib/hike-difficulty";
import HikeMap from "@/components/HikeMapLoader";
import ExternalLink from "@/components/ExternalLink";

const PLAN_KEY = "hike-plan";

function todayLocal() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function Badge({ label }: { label: string }) {
  if (!label) return null;
  return (
    <span className="inline-flex items-center rounded-full border border-amber-700 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-950">
      {label}
    </span>
  );
}

type Trip = { location: string; arrivalDate: string; departureDate: string; coordinates?: { lat: number; lon: number } };

const emptyPlan: VisitPlan = { from: "", to: "", stars: [] };

function monthLabel(month: string) {
  const [year, num] = month.split("-");
  const name = new Date(Date.UTC(Number(year), Number(num) - 1, 1)).toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return `${name} ${year}`;
}

export default function HikesClient({
  initialPlan,
  planRejected,
}: {
  initialPlan: VisitPlan | null;
  planRejected: boolean;
}) {
  const { status } = useSession();
  const [hikes, setHikes] = useState<Hike[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [plan, setPlan] = useState<VisitPlan>(initialPlan || emptyPlan);
  const [stop, setStop] = useState("all");
  const [difficulty, setDifficulty] = useState("all");
  const [month, setMonth] = useState("all");
  const [dogsOnly, setDogsOnly] = useState(false);
  const [permitOnly, setPermitOnly] = useState(false);
  const [sort, setSort] = useState<SortMode>("default");
  const [mapStop, setMapStop] = useState("");
  const [focusId, setFocusId] = useState("");
  const [partySize, setPartySize] = useState(2);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [today, setToday] = useState("");
  const [planReady, setPlanReady] = useState(false);

  useEffect(() => {
    setToday(todayLocal());
    if (!window.location.search) {
      try {
        const stored = window.localStorage.getItem(PLAN_KEY);
        const restored = stored ? readPlan(stored) : null;
        if (restored) setPlan(restored);
        else if (stored) window.localStorage.removeItem(PLAN_KEY);
      } catch {
        // Safari private mode and blocked storage throw on read.
      }
    }
    setPlanReady(true);
  }, []);

  useEffect(() => {
    if (!planReady) return;
    try {
      window.localStorage.setItem(PLAN_KEY, planSearch(plan));
    } catch {
      // The plan still stays in page state when storage cannot be written.
    }
  }, [plan, planReady]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/hikes/public").then((res) => res.json()),
      fetch("/api/travel-data").then((res) => res.json()),
    ])
      .then(async ([hikeBody, tripBody]) => {
        if (cancelled) return;
        let parsed = readPublicHikes(hikeBody);
        setHikes(parsed.hikes);
        setTrips(Array.isArray(tripBody) ? tripBody : []);
        if (parsed.malformed) setMessage("The hike list could not be loaded.");
        // An older or missing version is still rendered from the normalized list.
        // A no-store refetch may replace it, but CloudFront can still serve the cached copy.
        if (parsed.version !== HIKE_PUBLIC_VERSION) {
          try {
            const retry = await fetch("/api/hikes/public", { cache: "no-store" });
            const retryBody = await retry.json().catch(() => null);
            if (cancelled) return;
            const retryParsed = readPublicHikes(retryBody);
            if (!retryParsed.malformed) {
              parsed = retryParsed;
              setHikes(parsed.hikes);
              setMessage((current) => (current === "The hike list could not be loaded." ? "" : current));
            }
          } catch {
            // Keep the first normalized list.
          }
        }
      })
      .catch(() => {
        if (!cancelled) setMessage("The hike list could not be loaded.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const stops = useMemo(() => [...new Set(hikes.map((hike) => hike.stop))], [hikes]);
  const months = useMemo(() => [...new Set(hikes.flatMap((hike) => hike.bestMonths || []))].sort(), [hikes]);

  const stayFor = (name: string) => {
    const trip = trips.find((item) => item.location === name);
    if (!trip) return null;
    const from = isoDay(trip.arrivalDate);
    const to = isoDay(trip.departureDate);
    return from && to ? { from, to } : null;
  };

  const visitMonths = plan.from && plan.to ? monthsBetween(plan.from, plan.to) : [];
  const overlapping = stops.filter((name) => {
    const stay = stayFor(name);
    return stay && plan.from && plan.to && overlaps(plan.from, plan.to, stay.from, stay.to);
  });

  const homeBases: HomeBase[] = trips
    .filter((trip) => trip.coordinates && Number.isFinite(trip.coordinates.lat) && Number.isFinite(trip.coordinates.lon))
    .filter((trip) => stops.some((stop) => stop === trip.location || stop.split(",")[0] === trip.location.split(",")[0]))
    .map((trip) => ({ name: trip.location, lat: trip.coordinates!.lat, lon: trip.coordinates!.lon }));

  const shown = sortHikes(hikes.filter((hike) => {
    if (stop !== "all" && hike.stop !== stop) return false;
    if (difficulty !== "all" && hike.difficulty !== difficulty) return false;
    if (month !== "all" && !(hike.bestMonths || []).includes(month)) return false;
    if (dogsOnly && !dogsAllowed(hike)) return false;
    if (permitOnly && !permitNeeded(hike)) return false;
    return true;
  }), sort);
  const mapHikes = mapStop ? shown.filter((hike) => hike.stop === mapStop) : shown;

  const planned = hikes.filter(isPlanned);
  const fitting = plan.from && plan.to
    ? hikes.filter((hike) => (hike.bestMonths || []).some((item) => visitMonths.includes(item)) && (overlapping.length === 0 || overlapping.includes(hike.stop)))
    : [];

  const share = () => {
    const path = `/hikes${planSearch(plan)}`;
    window.history.replaceState(null, "", path);
    const url = `${window.location.origin}${path}`;
    navigator.clipboard?.writeText(url).then(() => setCopied(true)).catch(() => setCopied(false));
  };

  const clearPlan = () => {
    setPlan(emptyPlan);
    try {
      window.localStorage.removeItem(PLAN_KEY);
    } catch {
      // Clearing the address is enough when storage is unavailable.
    }
    window.history.replaceState(null, "", "/hikes");
    setCopied(false);
  };

  const rows = today ? permitRows(hikes, today) : [];
  const nextId = rows.find((row) => row.sortDate !== "9999-12-31")?.hikeId;

  const toggleStar = (id: string) => {
    setPlan((current) => ({
      ...current,
      stars: current.stars.includes(id) ? current.stars.filter((item) => item !== id) : [...current.stars, id].slice(0, 20),
    }));
  };

  const sendRequest = async (event: FormEvent) => {
    event.preventDefault();
    setMessage("");
    const res = await fetch("/api/hike-requests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        arrival: plan.from,
        departure: plan.to,
        hikeIds: plan.stars,
        partySize,
        note,
      }),
    });
    const body = await res.json().catch(() => ({}));
    setMessage(res.ok ? "Request sent." : body.error || "The request could not be sent.");
  };

  return (
    <main className="min-h-screen bg-gray-50 text-gray-800">
      <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
        <header>
          <h1 className="text-3xl font-extrabold text-gray-900">Hikes</h1>
          <p className="mt-2 text-gray-600">
            Trails near the stays, a visit planner, and a way for signed-in friends to ask to join a hike.
          </p>
        </header>

        {planRejected && (
          <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            That shared plan could not be read. Choose dates again.
          </p>
        )}

        <section className="bg-white rounded-2xl border-2 border-amber-700 p-5 space-y-3">
          <h2 className="text-xl font-bold">Permits &amp; lotteries</h2>
          <p className="text-sm text-gray-700">One row per permitted hike, soonest date first. The next one is marked Next.</p>
          <ol className="space-y-3">
            {rows.map((row) => (
              <li key={row.hikeId} className={`rounded-xl border p-3 ${row.hikeId === nextId ? "border-amber-700 bg-amber-50" : "border-gray-200"}`}>
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {row.hikeId === nextId && <span className="text-xs font-bold uppercase tracking-wide">Next</span>}
                  <a className="text-blue-800 underline" href={`#hike-${row.hikeId}`}>{row.hikeName}</a>
                  <Badge label={row.kind} />
                  {row.permitLink && <ExternalLink className="text-sm font-semibold text-blue-800 underline" href={row.permitLink}>Permit page</ExternalLink>}
                </p>
                {row.chips.length === 0 && hikes.find((hike) => hike.id === row.hikeId)?.permitDeadlineNotes && (
                  <p className="mt-2 text-sm text-gray-700">{hikes.find((hike) => hike.id === row.hikeId)?.permitDeadlineNotes}</p>
                )}
                <ul className="mt-2 flex flex-wrap gap-2">
                  {row.chips.map((chip) => (
                    <li
                      key={chip.month}
                      className={`rounded-full border px-2 py-1 text-xs font-semibold ${chip.state === "open" ? "border-amber-700 bg-amber-100 text-amber-950" : "border-gray-300 bg-white text-gray-800"}`}
                    >
                      {chip.label}: {chip.detail}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>

        <section className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
          <h2 className="text-xl font-bold">Planned hikes</h2>
          {planned.length === 0 ? (
            <p className="text-sm text-gray-600">No hike is marked planned or booked yet.</p>
          ) : (
            <ul className="space-y-3">
              {planned.map((hike) => (
                <li key={hike.id} className="border border-gray-100 rounded-xl p-3">
                  <p className="font-semibold flex flex-wrap items-center gap-2">{hike.name} <Badge label={permitBadge(hike)} /></p>
                  <p className="text-sm text-gray-600">
                    {hike.stop}
                    {hike.plannedDate ? ` · ${hike.plannedDate}` : ""}
                    {hike.status === "planned" && advancePermit(hike) ? " · permit pending" : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4">
          <h2 className="text-xl font-bold">Visit planner</h2>
          <div className="flex flex-wrap gap-3">
            <label className="text-sm">
              Arrival
              <input
                type="date"
                value={plan.from}
                onChange={(event) => setPlan((current) => ({ ...current, from: event.target.value }))}
                className="mt-1 block border border-gray-200 rounded-xl px-3 py-2"
              />
            </label>
            <label className="text-sm">
              Departure
              <input
                type="date"
                value={plan.to}
                onChange={(event) => setPlan((current) => ({ ...current, to: event.target.value }))}
                className="mt-1 block border border-gray-200 rounded-xl px-3 py-2"
              />
            </label>
            <button type="button" onClick={share} className="self-end bg-blue-600 text-white font-semibold px-4 py-2 rounded-xl text-sm">
              Copy plan link
            </button>
            <button type="button" onClick={clearPlan} className="self-end border border-gray-300 font-semibold px-4 py-2 rounded-xl text-sm">
              Clear plan
            </button>
          </div>
          {copied && <p className="text-sm text-green-700">Link copied.</p>}
          {plan.from && plan.to && (
            <div className="space-y-3 text-sm">
              <p>
                {overlapping.length
                  ? `These dates overlap ${overlapping.join(" and ")}.`
                  : "These dates do not overlap a stay that has hikes."}
              </p>
              <div>
                <h3 className="font-semibold">Hikes that fit these months</h3>
                <ul className="mt-1 list-disc pl-5">
                  {fitting.map((hike) => (
                    <li key={hike.id}>
                      <button type="button" onClick={() => toggleStar(hike.id)} className="text-left underline">
                        {plan.stars.includes(hike.id) ? "★ " : "☆ "}
                        {hike.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              {plan.stars.map((id) => {
                const hike = hikes.find((item) => item.id === id);
                if (!hike) return null;
                const windows = windowsForHike(hike.permitIds, visitMonths);
                return (
                  <div key={id} className="rounded-xl border border-gray-200 p-3">
                    <p className="font-semibold flex flex-wrap items-center gap-2">{hike.name} <Badge label={permitBadge(hike)} /></p>
                    {!permitNeeded(hike) ? <p>No permit is listed for this hike.</p> : windows.length === 0 ? <p>{hike.permitDeadlineNotes || "A permit or ticket is required. See the official link on the hike card."}</p> : windows.map((window) => (
                      <p key={window.id}>
                        <ExternalLink className="underline" href={window.link}>{window.name}</ExternalLink>
                        {": "}
                        {today ? windowState(window, today) : ""}
                        {". "}
                        {window.detail}
                      </p>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
          <h2 className="text-xl font-bold">Map</h2>
          <div className="flex flex-wrap gap-2">
            {stops.map((name) => (
              <button key={name} type="button" onClick={() => setMapStop(name)} className={`rounded-full border px-3 py-1 text-sm ${mapStop === name ? "border-blue-700 bg-blue-50" : "border-gray-300"}`}>
                {name}
              </button>
            ))}
            <button type="button" onClick={() => setMapStop("")} className="rounded-full border border-gray-300 px-3 py-1 text-sm">All stops</button>
          </div>
          <HikeMap hikes={mapHikes} bases={homeBases.filter((base) => !mapStop || base.name === mapStop || mapStop.split(",")[0] === base.name.split(",")[0])} focusId={focusId} starred={plan.stars} onStar={toggleStar} />
          <p className="text-sm text-gray-600">
            <span className="mr-2 inline-flex items-center gap-1"><span className="inline-flex h-5 w-8 items-center justify-center rounded-full border-2 border-black text-[10px] font-bold text-white" style={{ background: "#1e3a5f" }}>Home</span> home base</span>
            <span className="mr-2 inline-flex items-center gap-1"><span className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2 border-black text-[10px] font-bold text-white" style={{ background: difficultyStyle("").background }}>H</span> no permit</span>
            <span className="mr-2 inline-flex items-center gap-1"><span className="inline-flex h-5 w-5 items-center justify-center border-2 border-black text-[10px] font-bold text-white" style={{ background: difficultyStyle("").background, borderRadius: 2 }}>P</span> permit or ticket</span>
            <span className="mr-2 inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm border border-black" style={{ background: difficultyStyle("Easy").background }} /> easy</span>
            <span className="mr-2 inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm border border-black" style={{ background: difficultyStyle("Moderate").background }} /> moderate</span>
            <span className="mr-2 inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm border border-black" style={{ background: difficultyStyle("Strenuous").background }} /> strenuous</span>
            <span className="mr-2 inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm border border-black" style={{ background: difficultyStyle("").background }} /> difficulty not listed</span>
            <span className="inline-flex items-center gap-1"><span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-black bg-white" aria-hidden="true"><svg viewBox="0 0 16 16" width="11" height="11"><circle cx="4.2" cy="5.2" r="1.5" fill="#111" /><circle cx="8" cy="3.6" r="1.5" fill="#111" /><circle cx="11.8" cy="5.2" r="1.5" fill="#111" /><ellipse cx="8" cy="10.2" rx="3.1" ry="2.5" fill="#111" /></svg></span> dogs allowed</span>
            . The trail guide below is the same list.
          </p>
        </section>

        <section className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4">
          <h2 className="text-xl font-bold">Trail guide</h2>
          <label className="text-sm">
            Sort
            <select value={sort} onChange={(event) => setSort(event.target.value as SortMode)} className="ml-2 border border-gray-200 rounded-xl px-3 py-2">
              <option value="default">Sheet order</option>
              <option value="drive">Drive time</option>
              <option value="length">Trail length</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-3 text-sm">
            <select value={stop} onChange={(event) => setStop(event.target.value)} className="border border-gray-200 rounded-xl px-3 py-2">
              <option value="all">All stops</option>
              {stops.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            <select value={difficulty} onChange={(event) => setDifficulty(event.target.value)} className="border border-gray-200 rounded-xl px-3 py-2">
              <option value="all">All difficulties</option>
              <option>Easy</option>
              <option>Moderate</option>
              <option>Strenuous</option>
            </select>
            <select value={month} onChange={(event) => setMonth(event.target.value)} className="border border-gray-200 rounded-xl px-3 py-2">
              <option value="all">All months</option>
              {months.map((item) => <option key={item} value={item}>{monthLabel(item)}</option>)}
            </select>
            <label className="flex items-center gap-2"><input type="checkbox" checked={dogsOnly} onChange={(event) => setDogsOnly(event.target.checked)} /> Dogs OK</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={permitOnly} onChange={(event) => setPermitOnly(event.target.checked)} /> Permit needed</label>
          </div>
          {loading ? <p>Loading hikes…</p> : shown.length === 0 ? <p className="text-sm text-gray-600">No hikes match these filters.</p> : (
            <ul className="space-y-3">
              {shown.map((hike) => (
                <li key={hike.id} id={`hike-${hike.id}`} className="border border-gray-100 rounded-xl p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">
                        {hike.link ? <ExternalLink className="text-blue-700 underline" href={hike.link}>{hike.name}</ExternalLink> : hike.name}
                      </p>
                      <p className="text-sm text-gray-600 flex flex-wrap items-center gap-2">{hike.stop} · {hike.area} · <span style={{ color: DIFFICULTY_LABEL_COLOR[difficultyTier(hike.difficulty)] }}>{hike.difficulty || "Difficulty not listed"}</span> <Badge label={permitBadge(hike)} /></p>
                    </div>
                    <button type="button" onClick={() => toggleStar(hike.id)} className="text-sm font-semibold text-blue-700">
                      {plan.stars.includes(hike.id) ? "Starred" : "Star"}
                    </button>
                  </div>
                  <p className="mt-2 text-sm">{hike.description}</p>
                  <p className="mt-1 text-sm text-gray-600">{hike.distance} · {hike.gain} · {driveLabel(hike, homeBases)} · {(hike.bestMonths || []).map(monthLabel).join(", ")}</p>
                  {hike.trailheadLat != null && <button type="button" className="mt-1 text-sm underline" onClick={() => setFocusId(hike.id)}>Show on map</button>}
                  <p className="mt-1 text-sm text-gray-600">{hike.dogNotes} {hike.accessNotes}</p>
                  {hike.permitDeadlineNotes && <p className="mt-1 text-sm text-gray-700">{hike.permitDeadlineNotes}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
          <h2 className="text-xl font-bold">Ask to join a hike</h2>
          {status !== "authenticated" ? (
            <p className="text-sm text-gray-600">Sign in to send a hike request. The dates and starred hikes above are included.</p>
          ) : (
            <form onSubmit={sendRequest} className="space-y-3">
              <p className="text-sm text-gray-600">
                {plan.from && plan.to ? `${plan.from} to ${plan.to}` : "Choose arrival and departure in the planner."}
                {plan.stars.length ? ` · ${plan.stars.length} starred` : ""}
              </p>
              <label className="block text-sm">
                Party size
                <input type="number" min={1} max={12} value={partySize} onChange={(event) => setPartySize(Number(event.target.value))} className="mt-1 block border border-gray-200 rounded-xl px-3 py-2" />
              </label>
              <label className="block text-sm">
                Note
                <textarea value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} className="mt-1 block w-full border border-gray-200 rounded-xl px-3 py-2" />
              </label>
              <button type="submit" className="bg-slate-900 text-white font-semibold px-4 py-2 rounded-xl text-sm">Send request</button>
            </form>
          )}
          {message && <p className="text-sm">{message}</p>}
        </section>
      </div>
    </main>
  );
}
