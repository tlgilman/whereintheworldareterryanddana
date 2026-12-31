"use client";

import { useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { permitNeeded, type Hike } from "@/lib/hikes";
import { driveLabel, type HomeBase } from "@/lib/hike-sort";
import ExternalLink, { externalLinkHtml } from "@/components/ExternalLink";

const TILES = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}";
const ATTRIBUTION = `Map services and data available from ${externalLinkHtml("https://www.usgs.gov/programs/national-geospatial-program/national-map", "U.S. Geological Survey, National Geospatial Program")}.`;
const LEAFLET_PREFIX = externalLinkHtml("https://leafletjs.com", "Leaflet");

function pin(label: string, shape: "house" | "permit" | "hike") {
  const radius = shape === "permit" ? "2px" : "999px";
  const background = shape === "house" ? "#1e3a5f" : shape === "permit" ? "#7c2d12" : "#14532d";
  const width = shape === "house" ? 44 : 28;
  return L.divIcon({
    className: "",
    html: `<span style="display:flex;align-items:center;justify-content:center;width:${width}px;height:28px;border:2px solid #111;border-radius:${radius};background:${background};color:#fff;font:700 11px sans-serif">${label}</span>`,
    iconSize: [width, 28],
    iconAnchor: [width / 2, 14],
  });
}

function Fit({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = points.map((point) => point.join(",")).join(";");
  useEffect(() => {
    if (points.length === 0) return;
    map.fitBounds(points, { padding: [24, 24], maxZoom: 11 });
  }, [map, key, points]);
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
  const [movable, setMovable] = useState(false);
  const pins = hikes.filter((hike) => hike.trailheadLat != null && hike.trailheadLon != null);
  const focus = pins.find((hike) => hike.id === focusId);
  const points: [number, number][] = useMemo(() => [
    ...bases.map((base) => [base.lat, base.lon] as [number, number]),
    ...pins.map((hike) => [hike.trailheadLat!, hike.trailheadLon!] as [number, number]),
  ], [bases, pins]);
  const center = points[0] || [37.18, -113.3];

  return (
    <div>
      <p className="mb-2 text-sm text-gray-600">The page scrolls past the map. Tap the map to move it.</p>
      <button type="button" className="mb-2 text-sm underline" onClick={() => setMovable(true)}>
        {movable ? "Map can be moved" : "Tap to move the map"}
      </button>
    <MapContainer
      center={center}
      zoom={9}
      scrollWheelZoom={false}
      dragging={movable}
      className="h-80 w-full rounded-xl"
      style={{ height: "20rem", width: "100%" }}
    >
      <LeafletPrefix />
      <TileLayer url={TILES} attribution={ATTRIBUTION} />
      <Fit points={points} />
      <PanTo target={focus ? [focus.trailheadLat!, focus.trailheadLon!] : null} />
      {bases.map((base) => (
        <Marker key={base.name} position={[base.lat, base.lon]} icon={pin("Home", "house")} keyboard>
          <Tooltip>{base.name}</Tooltip>
          <Popup>{base.name} home base</Popup>
        </Marker>
      ))}
      {pins.map((hike) => {
        const permit = permitNeeded(hike);
        return (
          <Marker
            key={hike.id}
            position={[hike.trailheadLat!, hike.trailheadLon!]}
            icon={pin(permit ? "P" : "H", permit ? "permit" : "hike")}
            keyboard
          >
            <Tooltip>{hike.name}</Tooltip>
            <Popup>
              <strong>{hike.name}</strong>
              <br />
              {hike.lengthMiles != null ? `${hike.lengthMiles} mi` : hike.distance || "Length not listed"}
              <br />
              {driveLabel(hike, bases)}
              <br />
              {hike.difficulty}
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
    </div>
  );
}
