"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useSession } from "next-auth/react";
import { isPlanned, permitNeeded, type Hike } from "@/lib/hikes";
import { isoDay, monthsBetween, overlaps, planSearch, type VisitPlan } from "@/lib/hike-plan";
import { windowsFor } from "@/lib/hike-permits";

type Trip = { location: string; arrivalDate: string; departureDate: string };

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
  const [partySize, setPartySize] = useState(2);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/hikes/public").then((res) => res.json()),
      fetch("/api/travel-data").then((res) => res.json()),
    ])
      .then(([hikeBody, tripBody]) => {
        if (cancelled) return;
        setHikes(Array.isArray(hikeBody?.hikes) ? hikeBody.hikes : []);
        setTrips(Array.isArray(tripBody) ? tripBody : []);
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
  const months = useMemo(() => [...new Set(hikes.flatMap((hike) => hike.bestMonths))].sort(), [hikes]);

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

  const shown = hikes.filter((hike) => {
    if (stop !== "all" && hike.stop !== stop) return false;
    if (difficulty !== "all" && hike.difficulty !== difficulty) return false;
    if (month !== "all" && !hike.bestMonths.includes(month)) return false;
    if (dogsOnly && !hike.dogs) return false;
    if (permitOnly && !permitNeeded(hike)) return false;
    return true;
  });

  const planned = hikes.filter(isPlanned);
  const fitting = plan.from && plan.to
    ? hikes.filter((hike) => hike.bestMonths.some((item) => visitMonths.includes(item)) && (overlapping.length === 0 || overlapping.includes(hike.stop)))
    : [];

  const share = () => {
    const path = `/hikes${planSearch(plan)}`;
    window.history.replaceState(null, "", path);
    const url = `${window.location.origin}${path}`;
    navigator.clipboard?.writeText(url).then(() => setCopied(true)).catch(() => setCopied(false));
  };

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

        <section className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
          <h2 className="text-xl font-bold">Planned hikes</h2>
          {planned.length === 0 ? (
            <p className="text-sm text-gray-600">No hike is marked planned or booked yet.</p>
          ) : (
            <ul className="space-y-3">
              {planned.map((hike) => (
                <li key={hike.id} className="border border-gray-100 rounded-xl p-3">
                  <p className="font-semibold">{hike.name}</p>
                  <p className="text-sm text-gray-600">
                    {hike.stop}
                    {hike.plannedDate ? ` · ${hike.plannedDate}` : ""}
                    {hike.status === "planned" && permitNeeded(hike) ? " · permit pending" : ""}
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
              {overlapping.flatMap((name) => windowsFor(name, visitMonths)).map((window) => (
                <p key={window.id}>
                  <a className="font-semibold text-blue-700 underline" href={window.link}>{window.name}</a>
                  {": "}
                  {window.detail}
                </p>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4">
          <h2 className="text-xl font-bold">Trail guide</h2>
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
                <li key={hike.id} className="border border-gray-100 rounded-xl p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">
                        {hike.link ? <a className="text-blue-700 underline" href={hike.link}>{hike.name}</a> : hike.name}
                      </p>
                      <p className="text-sm text-gray-600">{hike.stop} · {hike.area} · {hike.difficulty}</p>
                    </div>
                    <button type="button" onClick={() => toggleStar(hike.id)} className="text-sm font-semibold text-blue-700">
                      {plan.stars.includes(hike.id) ? "Starred" : "Star"}
                    </button>
                  </div>
                  <p className="mt-2 text-sm">{hike.description}</p>
                  <p className="mt-1 text-sm text-gray-600">{hike.distance} · {hike.gain} · {hike.drive} drive · {hike.bestMonths.map(monthLabel).join(", ")}</p>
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
