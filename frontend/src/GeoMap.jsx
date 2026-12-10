import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ViewfinderCircleIcon as Crosshair,
  MapPinIcon as MapPin,
  XMarkIcon as X,
} from '@heroicons/react/24/outline';

export default function GeoMap({ map, board, route, onChoose }) {
  const host = useRef(null),
    instance = useRef(null),
    layers = useRef(null),
    area = useRef(null),
    [selected, select] = useState(null);
  useEffect(() => {
    const view = L.map(host.current, {
      attributionControl: false,
      preferCanvas: true,
      zoomSnap: 0.25,
      zoomControl: true,
      minZoom: 11,
      maxZoom: 19,
    });
    view.zoomControl.setPosition('topright');
    instance.current = view;
    layers.current = {
      roads: L.layerGroup().addTo(view),
      route: L.layerGroup().addTo(view),
      units: L.layerGroup().addTo(view),
    };
    const resize = new ResizeObserver(() => view.invalidateSize());
    resize.observe(host.current);
    return () => {
      resize.disconnect();
      view.remove();
      instance.current = null;
    };
  }, []);
  useEffect(() => {
    const view = instance.current,
      layer = layers.current.roads;
    layer.clearLayers();
    const positions = Object.fromEntries(map.sites.map((n) => [n.id, [n.latitude, n.longitude]]));
    const grid = (y, x) => 'g' + String(y).padStart(2, '0') + '-' + String(x).padStart(2, '0');
    for (let y = 0; y < 14; y++)
      for (let x = 0; x < 14; x++) {
        const block = [grid(y, x), grid(y, x + 1), grid(y + 1, x + 1), grid(y + 1, x)].map((k) => positions[k]);
        if (block.some((p) => !p)) continue;
        L.polygon(block, {
          stroke: false,
          fillColor: (x * 7 + y * 3) % 17 < 3 ? '#b7d3b3' : '#dbe0d4',
          fillOpacity: 0.9,
          interactive: false,
        }).addTo(layer);
      }
    for (const road of map.roads) {
      if (!road.blocked && road.from[0] === 'g' && road.to[0] === 'g' && road.from > road.to) continue;
      const points = map.shapes?.[road.from + '/' + road.to] || [positions[road.from], positions[road.to]];
      L.polyline(points, {
        color: road.blocked ? '#b54738' : road.speedKph >= 40 ? '#e8d6aa' : '#fffef9',
        weight: road.blocked ? 4 : road.speedKph >= 40 ? 4 : 2,
        opacity: 1,
        dashArray: road.blocked ? '5 4' : null,
        interactive: false,
      }).addTo(layer);
    }
    const bounds = L.latLngBounds(map.sites.filter((n) => n.id !== 'isolated').map((n) => positions[n.id]));
    if (!area.current) view.fitBounds(bounds, { padding: [12, 12] });
    area.current = bounds;
    function pick(event) {
      const nearby = map.sites
        .map((n) => ({ n, d: view.distance(event.latlng, positions[n.id]) }))
        .sort((a, b) => a.d - b.d)[0];
      if (nearby.d < 300) select({ node: nearby.n.id, label: nearby.n.label });
    }
    view.on('click', pick);
    return () => view.off('click', pick);
  }, [map]);
  useEffect(() => {
    const layer = layers.current.route;
    layer.clearLayers();
    const positions = Object.fromEntries(map.sites.map((s) => [s.id, [s.latitude, s.longitude]]));
    [route?.toPatient, route?.toHospital].forEach((leg, i) => {
      if (leg?.path.length > 1) {
        const points = leg.path.slice(1).flatMap((id, j) => map.shapes?.[leg.path[j] + '/' + id] || [positions[leg.path[j]], positions[id]]);
        L.polyline(points, { color: 'white', weight: 7, interactive: false }).addTo(layer);
        L.polyline(points, { color: i ? '#0c8a74' : '#2768ba', weight: 4, interactive: false }).addTo(layer);
      }
    });
  }, [map, JSON.stringify(route?.toPatient?.path), JSON.stringify(route?.toHospital?.path)]);
  const pins = [
    ...board.hospitals.map((h) => ({ node: h.node, label: h.label, icon: '+', color: 'facility' })),
    ...board.units.map((u) => ({ node: u.node, label: u.id, icon: 'U', color: 'unit' })),
    ...board.incidents
      .filter((i) => i.node && !['Closed', 'Cancelled'].includes(i.state))
      .map((i) => ({ node: i.node, label: i.id, icon: '!', color: 'incident' })),
  ];
  useEffect(() => {
    const layer = layers.current.units;
    layer.clearLayers();
    const index = Object.fromEntries(map.sites.map((s) => [s.id, [s.latitude, s.longitude]])),
      stack = {};
    for (const pin of pins) {
      const offset = stack[pin.node] || 0;
      stack[pin.node] = offset + 1;
      const tooltip = document.createElement('span');
      tooltip.textContent = pin.label;
      L.marker(index[pin.node], {
        title: pin.label,
        icon: L.divIcon({
          className: 'geo-pin ' + pin.color,
          html: pin.icon,
          iconSize: [20, 20],
          iconAnchor: [10 - offset * 12, 10],
        }),
      })
        .bindTooltip(tooltip)
        .on('click', () => select(pin))
        .addTo(layer);
    }
  }, [map, JSON.stringify(pins)]);
  return (
    <div className="geo-frame">
      <div className="geographic" ref={host} />
      <span className="map-label">
        <MapPin width={13} height={13} /> Lahore service area
      </span>
      <button
        className="geo-fit"
        aria-label="Fit network"
        onClick={() => instance.current.fitBounds(area.current, { padding: [12, 12] })}
      >
        <Crosshair width={16} height={16} />
      </button>
      {selected && (
        <div className="map-popup">
          <b>{selected.label}</b>
          {onChoose && <button onClick={() => onChoose(selected.node)}>Register here</button>}
          <button aria-label="Close map details" onClick={() => select(null)}>
            <X width={12} height={12} />
          </button>
        </div>
      )}
      <span className="map-source">{map.shapes ? 'Liberty Market · © OpenStreetMap contributors' : 'Simulated street network · Leaflet'}</span>
    </div>
  );
}
