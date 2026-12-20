import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { MapIcon, ShareIcon } from '@heroicons/react/24/outline';
import { getSiteCoords } from '../utils/format.js';

/**
 * Dual-mode map component consuming the exact docs/openapi.yaml CityMap schema:
 * - sites: [{ id, label, latitude, longitude }]
 * - roads: [{ from, to, lengthKm, speedKph, blocked }]
 * Supports Leaflet map view (offline-ready polylines + optional OSM tiles)
 * and a clean Street Diagram graph view.
 */
export function MapView({
  sites = [],
  roads = [],
  units = [],
  hospitals = [],
  incidents = [],
  plan = null,
  selectedIncidentId = null,
  onSelectSite = null,
  height = 380,
}) {
  const [mode, setMode] = useState('leaflet');
  const [useOsmTiles, setUseOsmTiles] = useState(false);
  const mapHostRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const tileLayerRef = useRef(null);

  const siteMap = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites]);

  const primaryJourney = plan?.dijkstra || plan?.astar || null;
  const leg1Path = primaryJourney?.toPatient?.path || [];
  const leg2Path = primaryJourney?.toHospital?.path || [];

  const leg1Pairs = useMemo(() => pathToPairs(leg1Path), [leg1Path]);
  const leg2Pairs = useMemo(() => pathToPairs(leg2Path), [leg2Path]);

  useEffect(() => {
    if (mode !== 'leaflet' || !mapHostRef.current) return undefined;
    const map = L.map(mapHostRef.current, {
      center: [31.5095, 74.342],
      zoom: 14,
      zoomControl: true,
      attributionControl: useOsmTiles,
    });
    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;
    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      tileLayerRef.current = null;
    };
  }, [mode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (useOsmTiles) {
      tileLayerRef.current = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 18,
      }).addTo(map);
    }
  }, [useOsmTiles, mode]);

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map || sites.length === 0) return;

    group.clearLayers();

    for (const r of roads) {
      const c1 = getSiteCoords(siteMap.get(r.from));
      const c2 = getSiteCoords(siteMap.get(r.to));
      if (!c1 || !c2) continue;
      const fromLabel = siteMap.get(r.from)?.label || r.from;
      const toLabel = siteMap.get(r.to)?.label || r.to;
      const speed = r.speedKph ?? r.speedKmh;
      L.polyline(
        [c1, c2],
        r.blocked
          ? { color: '#DC2626', weight: 4, dashArray: '7 7', opacity: 0.9 }
          : { color: '#94A3B8', weight: 3, opacity: 0.65 },
      )
        .bindTooltip(`${fromLabel} → ${toLabel}${r.blocked ? ' (Closed)' : speed ? ` (${speed} km/h)` : ''}`)
        .addTo(group);
    }

    drawRoutePath(group, siteMap, leg1Path, '#1D4ED8', 6, 'Ambulance to Scene');
    drawRoutePath(group, siteMap, leg2Path, '#059669', 6, 'Scene to Hospital');

    for (const s of sites) {
      const coords = getSiteCoords(s);
      if (!coords) continue;
      const marker = L.circleMarker(coords, {
        radius: 5,
        color: '#475569',
        weight: 1.5,
        fillColor: '#FFFFFF',
        fillOpacity: 1,
      }).bindTooltip(s.label || s.id);
      if (onSelectSite) marker.on('click', () => onSelectSite(s.id));
      marker.addTo(group);
    }

    for (const u of units) {
      const coords = getSiteCoords(siteMap.get(u.node));
      if (!coords) continue;
      L.marker(coords, {
        icon: L.divIcon({
          className: '',
          html: `<div class="saferoute-pin ${u.available ? 'saferoute-pin--unit' : 'saferoute-pin--unit-busy'}" style="width:26px;height:26px;">U</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        }),
      })
        .bindTooltip(`${u.id} · ${u.available ? 'Available' : 'Assigned'}`)
        .addTo(group);
    }

    for (const h of hospitals) {
      const coords = getSiteCoords(siteMap.get(h.node));
      if (!coords) continue;
      L.marker(coords, {
        icon: L.divIcon({
          className: '',
          html: `<div class="saferoute-pin ${h.er && h.beds > 0 ? 'saferoute-pin--hospital' : 'saferoute-pin--hospital-closed'}" style="width:28px;height:28px;font-size:15px;">+</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        }),
      })
        .bindTooltip(`${h.label} · ${h.er ? `${h.beds} free beds` : 'ER Closed'}`)
        .addTo(group);
    }

    for (const inc of incidents.filter((i) => i.node && !['Closed', 'Cancelled'].includes(i.state))) {
      const coords = getSiteCoords(siteMap.get(inc.node));
      if (!coords) continue;
      const isSelected = inc.id === selectedIncidentId;
      L.marker(coords, {
        icon: L.divIcon({
          className: '',
          html: `<div class="saferoute-pin ${inc.severity >= 4 ? 'saferoute-pin--incident' : 'saferoute-pin--incident-mid'}" style="width:${isSelected ? 32 : 26}px;height:${isSelected ? 32 : 26}px;${isSelected ? 'box-shadow:0 0 0 4px rgba(220,38,38,0.28);' : ''}">!</div>`,
          iconSize: [isSelected ? 32 : 26, isSelected ? 32 : 26],
          iconAnchor: [isSelected ? 16 : 13, isSelected ? 16 : 13],
        }),
      })
        .bindTooltip(`${inc.id} (P${inc.severity}) · ${inc.kind || 'Emergency'}`)
        .addTo(group);
    }

    const validCoords = sites.map(getSiteCoords).filter(Boolean);
    if (validCoords.length > 0) {
      map.fitBounds(L.latLngBounds(validCoords).pad(0.14));
    }
  }, [mode, sites, roads, units, hospitals, incidents, leg1Path, leg2Path, selectedIncidentId, siteMap, onSelectSite]);

  return (
    <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMode('leaflet')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              mode === 'leaflet' ? 'bg-[#1D4ED8] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            Map View
          </button>
          <button
            type="button"
            onClick={() => setMode('diagram')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              mode === 'diagram' ? 'bg-[#1D4ED8] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ShareIcon className="h-3.5 w-3.5" />
            Street Diagram
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          {mode === 'leaflet' && (
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={useOsmTiles}
                onChange={(e) => setUseOsmTiles(e.target.checked)}
                className="accent-[#1D4ED8]"
              />
              Background Map Tiles
            </label>
          )}
          <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-full bg-[#1D4ED8]" /> Ambulance / To Scene</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-full bg-[#059669]" /> Hospital / To ER</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-full bg-[#DC2626]" /> Incident / Closed Road</span>
        </div>
      </div>

      {sites.length === 0 ? (
        <div
          style={{ height }}
          className="flex flex-col items-center justify-center bg-[#F8FAFC] px-6 text-center text-xs text-slate-500"
        >
          <MapIcon className="mb-2 h-8 w-8 text-slate-300" />
          <p className="font-semibold text-slate-600">No map data available yet</p>
          <p className="mt-1">Map locations and roads will load automatically once the backend connects.</p>
        </div>
      ) : mode === 'leaflet' ? (
        <div ref={mapHostRef} style={{ height }} className="w-full" aria-label="Dispatch map" />
      ) : (
        <StreetDiagram
          sites={sites}
          roads={roads}
          units={units}
          hospitals={hospitals}
          incidents={incidents}
          leg1Pairs={leg1Pairs}
          leg2Pairs={leg2Pairs}
          selectedIncidentId={selectedIncidentId}
          onSelectSite={onSelectSite}
          height={height}
        />
      )}
    </div>
  );
}

function StreetDiagram({
  sites,
  roads,
  units,
  hospitals,
  incidents,
  leg1Pairs,
  leg2Pairs,
  selectedIncidentId,
  onSelectSite,
  height,
}) {
  const width = 760;
  const pad = 48;
  const validCoords = sites.map(getSiteCoords).filter(Boolean);
  const lats = validCoords.map((c) => c[0]);
  const lngs = validCoords.map((c) => c[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);

  const project = (site) => {
    const c = getSiteCoords(site);
    if (!c) return null;
    return {
      x: pad + ((c[1] - minLng) / Math.max(0.0001, maxLng - minLng)) * (width - pad * 2),
      y: pad + ((maxLat - c[0]) / Math.max(0.0001, maxLat - minLat)) * (height - pad * 2),
    };
  };
  const siteMap = new Map(sites.map((s) => [s.id, s]));
  const isEdgeIn = (pairs, a, b) => pairs.has(`${a}->${b}`) || pairs.has(`${b}->${a}`);

  return (
    <div className="bg-[#F8FAFC] p-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full rounded-lg bg-[#EEF2F6]"
        style={{ height }}
        role="img"
        aria-label="Street diagram view"
      >
        {roads.map((r, idx) => {
          const p1 = project(siteMap.get(r.from));
          const p2 = project(siteMap.get(r.to));
          if (!p1 || !p2) return null;
          const inLeg1 = isEdgeIn(leg1Pairs, r.from, r.to);
          const inLeg2 = isEdgeIn(leg2Pairs, r.from, r.to);
          const stroke = r.blocked ? '#DC2626' : inLeg1 ? '#1D4ED8' : inLeg2 ? '#059669' : '#CBD5E1';
          const strokeWidth = r.blocked ? 3 : inLeg1 || inLeg2 ? 4.5 : 2;
          return (
            <line
              key={`${r.from}-${r.to}-${idx}`}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={stroke}
              strokeWidth={strokeWidth}
              strokeDasharray={r.blocked ? '6 6' : undefined}
              strokeLinecap="round"
            />
          );
        })}

        {sites.map((s) => {
          const p = project(s);
          if (!p) return null;
          const unit = units.find((u) => u.node === s.id);
          const hosp = hospitals.find((h) => h.node === s.id);
          const inc = incidents.find((i) => i.node === s.id && !['Closed', 'Cancelled'].includes(i.state));
          const shortName = (s.label || s.id).split(' ').slice(0, 2).join(' ');
          return (
            <g
              key={s.id}
              onClick={() => onSelectSite?.(s.id)}
              className={onSelectSite ? 'cursor-pointer' : undefined}
            >
              <circle
                cx={p.x}
                cy={p.y}
                r={inc ? 12 : hosp ? 11 : unit ? 10 : 5}
                fill={
                  inc
                    ? inc.severity >= 4 ? '#DC2626' : '#D97706'
                    : hosp
                      ? hosp.er && hosp.beds > 0 ? '#059669' : '#94A3B8'
                      : unit
                        ? unit.available ? '#1D4ED8' : '#64748B'
                        : '#FFFFFF'
                }
                stroke={inc?.id === selectedIncidentId ? '#FEE2E2' : '#FFFFFF'}
                strokeWidth={inc?.id === selectedIncidentId ? 5 : 2}
              />
              {(inc || hosp || unit) && (
                <text x={p.x} y={p.y + 4} textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="700">
                  {inc ? '!' : hosp ? '+' : 'U'}
                </text>
              )}
              <text x={p.x} y={p.y + (inc || hosp || unit ? 24 : 16)} textAnchor="middle" fill="#334155" fontSize="10" fontWeight="600">
                {shortName}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function pathToPairs(path) {
  const set = new Set();
  for (let i = 0; i < path.length - 1; i += 1) {
    set.add(`${path[i]}->${path[i + 1]}`);
  }
  return set;
}

function drawRoutePath(group, siteMap, path, color, weight, tooltip) {
  if (!path || path.length < 2) return;
  const latlngs = path.map((id) => getSiteCoords(siteMap.get(id))).filter(Boolean);
  if (latlngs.length < 2) return;
  L.polyline(latlngs, { color, weight, opacity: 0.95 }).bindTooltip(tooltip).addTo(group);
}
