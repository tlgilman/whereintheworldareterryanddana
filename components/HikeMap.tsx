"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { dogsAllowed, permitNeeded, type Hike } from "@/lib/hikes";
import { difficultyStyle } from "@/lib/hike-difficulty";
import { driveLabel, type HomeBase } from "@/lib/hike-sort";
import ExternalLink, { externalLinkHtml } from "@/components/ExternalLink";

const TILES = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}";
const ATTRIBUTION = `Map services and data available from ${externalLinkHtml("https://www.usgs.gov/programs/national-geospatial-program/national-map", "U.S. Geological Survey, National Geospatial Program")}.`;
const LEAFLET_PREFIX = externalLinkHtml("https://leafletjs.com", "Leaflet");

const PAW = `<svg viewBox="0 0 16 16" width="10" height="10" aria-hidden="true"><circle cx="4.2" cy="5.2" r="1.5" fill="#111"/><circle cx="8" cy="3.6" r="1.5" fill="#111"/><circle cx="11.8" cy="5.2" r="1.5" fill="#111"/><ellipse cx="8" cy="10.2" rx="3.1" ry="2.5" fill="#111"/></svg>`;

function pin(label: string, shape: "house" | "permit" | "hike", difficulty = "", dogs = false, name = "") {
  const radius = shape === "permit" ? "2px" : "999px";
  const style = shape === "house"
    ? { background: "#1e3a5f", color: "#ffffff", tier: "home" }
    : difficultyStyle(difficulty);
  const width = shape === "house" ? 44 : 28;
  const badge = dogs
    ? `<span class="hike-dog" aria-hidden="true" style="position:absolute;top:-7px;right:-7px;display:flex;align-items:center;justify-content:center;width:16px;height:16px;border:1px solid #111;border-radius:999px;background:#fff">${PAW}</span>`
    : "";
  const accessible = name
    ? `${name}, ${dogs ? "dogs allowed" : "no dogs"}`
    : label;
  return L.divIcon({
    className: "",
    html: `<span class="hike-pin hike-pin-${style.tier}" data-difficulty="${style.tier}" data-dogs="${dogs ? "yes" : "no"}" role="img" aria-label="${accessible.replace(/"/g, "")}" style="position:relative;display:flex;align-items:center;justify-content:center;width:${width}px;height:28px;border:2px solid #111;border-radius:${radius};background:${style.background};color:${style.color};font:700 11px sans-serif">${label}${badge}</span>`,
    iconSize: [width, 28],
    iconAnchor: [width / 2, 14],
  });
}

function touchMap() {
  // Headless Chrome reports hover: none without being a phone. A coarse pointer is the touch case.
  return window.matchMedia("(pointer: coarse)").matches;
}

function boundsOf(points: [number, number][]) {
  return L.latLngBounds(points.map((point) => L.latLng(point[0], point[1])));
}

const fitIds = new WeakMap<L.Map, number>();

function fitPins(map: L.Map, points: [number, number][]) {
  if (points.length === 0) return;
  const bounds = boundsOf(points);
  const fitId = (fitIds.get(map) || 0) + 1;
  fitIds.set(map, fitId);
  // A stop or filter click can land while the first fit is still animating.
  // Cancel that flight, then measure the container before fitting again.
  map.stop();
  map.invalidateSize();
  map.setMinZoom(3);
  map.setMaxBounds(null);
  // Apply the fit immediately. An animated fit can be overwritten when the
  // previous fit is still flying, which leaves the old zoom in place.
  map.fitBounds(bounds, { padding: [28, 28], maxZoom: 12, animate: false });
  const settle = () => {
    if (fitIds.get(map) !== fitId) return;
    // A zoom-button animation can finish after this fit and put the old zoom back.
    map.stop();
    map.fitBounds(bounds, { padding: [28, 28], maxZoom: 12, animate: false });
    map.setMinZoom(Math.max(3, Math.floor(map.getZoom()) - 1));
    // Set the pan limit only after the fitted view is in place. Setting it
    // before the fit can pan the map away from the pins.
    map.setMaxBounds(bounds.pad(1));
  };
  window.setTimeout(settle, 400);
}

function Fit({ points, fitKey }: { points: [number, number][]; fitKey: number }) {
  const map = useMap();
  const key = points.map((point) => point.join(",")).join(";");
  const latest = useRef(points);
  latest.current = points;
  useEffect(() => {
    const fit = () => fitPins(map, latest.current);
    fit();
  }, [map, key, fitKey]);
  return null;
}

function LeafletPrefix() {
  const map = useMap();
  useEffect(() => {
    map.attributionControl?.setPrefix(LEAFLET_PREFIX);
  }, [map]);
  return null;
}

function PanTo({ target }: { target: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.setView(target, Math.max(map.getZoom(), 11));
  }, [map, target]);
  return null;
}

function MapState() {
  const map = useMap();
  useEffect(() => {
    const publish = () => {
      const center = map.getCenter();
      const node = map.getContainer();
      const bounds = map.getBounds();
      node.dataset.zoom = map.getZoom().toFixed(2);
      node.dataset.lat = center.lat.toFixed(5);
      node.dataset.lng = center.lng.toFixed(5);
      node.dataset.south = bounds.getSouth().toFixed(5);
      node.dataset.west = bounds.getWest().toFixed(5);
      node.dataset.north = bounds.getNorth().toFixed(5);
      node.dataset.east = bounds.getEast().toFixed(5);
    };
    publish();
    map.on("move zoom moveend zoomend", publish);
    return () => {
      map.off("move zoom moveend zoomend", publish);
    };
  }, [map]);
  return null;
}

function TouchGestures({ onHint }: { onHint: () => void }) {
  const map = useMap();
  const hint = useMemo(() => ({ show: onHint }), [onHint]);
  useEffect(() => {
    if (!touchMap()) {
      map.dragging.enable();
      map.scrollWheelZoom.enable();
      return;
    }
    map.dragging.disable();
    map.scrollWheelZoom.disable();
    const node = map.getContainer();
    node.style.touchAction = "pan-y";
    let pinch: { dist: number; zoom: number; lat: number; lng: number } | null = null;

    const containerPoint = (touch: Touch) => {
      const rect = node.getBoundingClientRect();
      return L.point(touch.clientX - rect.left, touch.clientY - rect.top);
    };
    const middle = (touches: TouchList) => {
      const a = containerPoint(touches[0]);
      const b = containerPoint(touches[1]);
      return {
        point: L.point((a.x + b.x) / 2, (a.y + b.y) / 2),
        dist: Math.max(1, a.distanceTo(b)),
      };
    };
    const start = (event: TouchEvent) => {
      if (event.touches.length === 1) hint.show();
      if (event.touches.length !== 2) return;
      event.preventDefault();
      const mid = middle(event.touches);
      const latlng = map.containerPointToLatLng(mid.point);
      pinch = { dist: mid.dist, zoom: map.getZoom(), lat: latlng.lat, lng: latlng.lng };
    };
    const move = (event: TouchEvent) => {
      if (!pinch || event.touches.length !== 2) return;
      event.preventDefault();
      const mid = middle(event.touches);
      const zoom = pinch.zoom + Math.log2(mid.dist / pinch.dist);
      map.setZoomAround(mid.point, zoom, { animate: false });
      const held = map.latLngToContainerPoint([pinch.lat, pinch.lng]);
      map.panBy(held.subtract(mid.point), { animate: false });
    };
    const end = (event: TouchEvent) => {
      if (event.touches.length < 2) pinch = null;
    };
    node.addEventListener("touchstart", start, { passive: false });
    node.addEventListener("touchmove", move, { passive: false });
    node.addEventListener("touchend", end);
    node.addEventListener("touchcancel", end);
    return () => {
      node.removeEventListener("touchstart", start);
      node.removeEventListener("touchmove", move);
      node.removeEventListener("touchend", end);
      node.removeEventListener("touchcancel", end);
    };
  }, [map, hint]);
  return null;
}

export default function HikeMap({
  hikes,
  bases,
  focusId,
  starred,
  onStar,
}: {
  hikes: Hike[];
  bases: HomeBase[];
  focusId: string;
  starred: string[];
  onStar: (id: string) => void;
}) {
  const [fitKey, setFitKey] = useState(0);
  const [hint, setHint] = useState(false);
  const showHint = useMemo(() => () => setHint(true), []);
  const pins = hikes.filter((hike) => hike.trailheadLat != null && hike.trailheadLon != null);
  const focus = pins.find((hike) => hike.id === focusId);
  const points: [number, number][] = useMemo(() => [
    ...bases.map((base) => [base.lat, base.lon] as [number, number]),
    ...pins.map((hike) => [hike.trailheadLat!, hike.trailheadLon!] as [number, number]),
  ], [bases, pins]);
  const center = points[0] || [37.18, -113.3];

  useEffect(() => {
    if (!touchMap()) return;
    setHint(true);
    const timer = window.setTimeout(() => setHint(false), 4000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div>
      {hint && <p className="mb-2 text-sm text-gray-600">Use two fingers to move the map</p>}
      <div className="relative">
        <MapContainer
          center={center}
          zoom={9}
          minZoom={3}
          maxZoom={16}
          zoomSnap={0.25}
          zoomDelta={0.5}
          wheelPxPerZoomLevel={90}
          scrollWheelZoom
          dragging
          doubleClickZoom
          keyboard
          className="h-80 w-full rounded-xl"
          style={{ height: "20rem", width: "100%" }}
        >
          <LeafletPrefix />
          <MapState />
          <TouchGestures onHint={showHint} />
          <TileLayer url={TILES} attribution={ATTRIBUTION} />
          <Fit points={points} fitKey={fitKey} />
          <PanTo target={focus ? [focus.trailheadLat!, focus.trailheadLon!] : null} />
          {bases.map((base) => (
            <Marker key={base.name} position={[base.lat, base.lon]} icon={pin("Home", "house")} keyboard>
              <Tooltip>{base.name}</Tooltip>
              <Popup>{base.name} home base</Popup>
            </Marker>
          ))}
          {pins.map((hike) => {
            const permit = permitNeeded(hike);
            const dogs = dogsAllowed(hike);
            return (
              <Marker
                key={hike.id}
                position={[hike.trailheadLat!, hike.trailheadLon!]}
                icon={pin(permit ? "P" : "H", permit ? "permit" : "hike", hike.difficulty, dogs, hike.name)}
                keyboard
                title={`${hike.name}, ${dogs ? "dogs allowed" : "no dogs"}`}
                alt={`${hike.name}, ${dogs ? "dogs allowed" : "no dogs"}`}
              >
                <Tooltip>{hike.name}. {dogs ? "Dogs allowed" : "No dogs"}</Tooltip>
                <Popup>
                  <strong>{hike.name}</strong>
                  <br />
                  {hike.lengthMiles != null ? `${hike.lengthMiles} mi` : hike.distance || "Length not listed"}
                  <br />
                  {driveLabel(hike, bases)}
                  <br />
                  {hike.difficulty}
                  <br />
                  {dogs ? "Dogs allowed" : "No dogs"}
                  {hike.dogNotes ? `. ${hike.dogNotes}` : ""}
                  <br />
                  {permit ? hike.permitType || "permit" : "no permit"}
                  <br />
                  <button type="button" onClick={() => onStar(hike.id)}>
                    {starred.includes(hike.id) ? "Starred" : "Star"}
                  </button>
                  {" · "}
                  <a href={`#hike-${hike.id}`}>Show card</a>
                  {hike.link && (
                    <>
                      <br />
                      <ExternalLink href={hike.link}>Hike info</ExternalLink>
                    </>
                  )}
                  {permit && hike.permitLink && (
                    <>
                      <br />
                      <ExternalLink href={hike.permitLink}>Permit page</ExternalLink>
                    </>
                  )}
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>
        <button
          type="button"
          className="absolute right-2 top-2 z-[500] rounded-md border border-gray-300 bg-white px-2 py-1 text-sm shadow-sm"
          onClick={() => setFitKey((value) => value + 1)}
        >
          Fit all pins
        </button>
      </div>
    </div>
  );
}
