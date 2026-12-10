import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ViewfinderCircleIcon as Crosshair,
  Square3Stack3DIcon as Layers,
  MinusIcon as Minus,
  PlusIcon as Plus,
  MapPinIcon as MapPin,
  XMarkIcon as X,
} from '@heroicons/react/24/outline';
import { Card } from './common.jsx';
import Geographic from './GeoMap.jsx';

function useSize(ref) {
  const [size, set] = useState([640, 340]);
  useEffect(() => {
    const ob = new ResizeObserver(([e]) => set([e.contentRect.width, e.contentRect.height]));
    ob.observe(ref.current);
    return () => ob.disconnect();
  }, []);
  return size;
}
export function SignInMap() {
  const ref = useRef(null),
    [w, h] = useSize(ref);
  useEffect(() => {
    const canvas = ref.current,
      ratio = window.devicePixelRatio || 1;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const c = canvas.getContext('2d');
    c.scale(ratio, ratio);
    c.fillStyle = '#0e2c39';
    c.fillRect(0, 0, w, h);
    c.save();
    c.translate(w * 0.5, h * 0.5);
    c.rotate(-0.32);
    const block = Math.max(31, w / 14);
    for (let y = -20; y < 22; y++)
      for (let x = -20; x < 22; x++) {
        const sx = x * block + Math.sin(y * 0.52) * block * 0.28,
          sy = y * block * 0.76 + Math.sin(x * 0.36) * block * 0.17;
        c.fillStyle = (x * x + y * y) % 11 < 3 ? '#19453f' : '#153641';
        c.fillRect(sx + 2, sy + 2, block - 5, block * 0.76 - 5);
        c.strokeStyle = '#264954';
        c.lineWidth = 0.8;
        c.strokeRect(sx + 2, sy + 2, block - 5, block * 0.76 - 5);
      }
    c.strokeStyle = '#30535c';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(-w, -h * 0.4);
    c.bezierCurveTo(-w * 0.08, h * 0.1, w * 0.1, -h * 0.06, w, h * 0.4);
    c.stroke();
    c.restore();
    const dots = [
      [0.16, 0.69],
      [0.32, 0.6],
      [0.44, 0.64],
      [0.57, 0.55],
      [0.55, 0.48],
      [0.73, 0.4],
      [0.83, 0.43],
    ];
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.strokeStyle = '#123c3d';
    c.lineWidth = 13;
    c.beginPath();
    dots.forEach(([x, y], i) => (i ? c.lineTo(w * x, h * y) : c.moveTo(w * x, h * y)));
    c.stroke();
    c.strokeStyle = '#6ce2bf';
    c.lineWidth = 3.8;
    c.stroke();
    for (const [i, caption, symbol] of [
      [0, 'AMB-01', '•'],
      [6, 'West Medical Centre', '+'],
    ]) {
      const [x, y] = [dots[i][0] * w, dots[i][1] * h];
      c.fillStyle = '#163c42';
      c.strokeStyle = '#8df2cf';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(x, y, 11, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = '#d4fff0';
      c.font = 'bold 13px system-ui';
      c.textAlign = 'center';
      c.fillText(symbol, x, y + 4);
      c.font = '600 11px system-ui';
      const width = c.measureText(caption).width + 20;
      c.fillStyle = '#0b222e';
      c.fillRect(x - width / 2, y + 18, width, 24);
      c.fillStyle = '#e1f6ed';
      c.fillText(caption, x, y + 34);
    }
  }, [w, h]);
  return <canvas className="sign-map" ref={ref} aria-label="Illustration of a simulated ambulance route" />;
}
function StreetCanvas({ map, board, route, onChoose }) {
  const parent = useRef(null),
    canvas = useRef(null),
    drag = useRef(null),
    hits = useRef([]);
  const [w, h] = useSize(parent),
    [cam, camera] = useState({ scale: 1, x: 0, y: 0 }),
    [selected, select] = useState(null);
  const sites = useMemo(() => Object.fromEntries(map.sites.map((s) => [s.id, s])), [map]);
  const bounds = useMemo(() => {
    const drawn = map.sites.filter((s) => s.id !== 'isolated');
    return [
      Math.min(...drawn.map((s) => s.longitude)),
      Math.max(...drawn.map((s) => s.longitude)),
      Math.min(...drawn.map((s) => s.latitude)),
      Math.max(...drawn.map((s) => s.latitude)),
    ];
  }, [map]);
  function project(site) {
    const [west, east, south, north] = bounds,
      factor = Math.min((w - 64) / ((east - west) * 0.85), (h - 43) / (north - south)) * cam.scale;
    return [
      w / 2 + cam.x + (site.longitude - (east + west) / 2) * factor * 0.85,
      h / 2 + cam.y - (site.latitude - (north + south) / 2) * factor,
    ];
  }
  function zoom(ratio) {
    camera((c) => ({ ...c, scale: Math.max(0.45, Math.min(10, c.scale * ratio)) }));
  }
  useEffect(() => {
    const el = canvas.current,
      ratio = window.devicePixelRatio || 1;
    el.width = w * ratio;
    el.height = h * ratio;
    const ctx = el.getContext('2d');
    ctx.scale(ratio, ratio);
    ctx.fillStyle = '#e9eee7';
    ctx.fillRect(0, 0, w, h);
    const pts = Object.fromEntries(map.sites.map((s) => [s.id, project(s)]));
    function path(ids) {
      ctx.beginPath();
      ids.forEach((id, j) => {
        const p = pts[id];
        if (p) j ? ctx.lineTo(...p) : ctx.moveTo(...p);
      });
    }
    const gid = (y, x) => 'g' + String(y).padStart(2, '0') + '-' + String(x).padStart(2, '0');
    for (let y = 0; y < 14; y++)
      for (let x = 0; x < 14; x++) {
        path([gid(y, x), gid(y, x + 1), gid(y + 1, x + 1), gid(y + 1, x)]);
        ctx.closePath();
        ctx.fillStyle = (x * 7 + y * 3) % 17 < 3 ? '#c8dfc5' : (y + x) % 4 === 0 ? '#dbdfd6' : '#e2e4dc';
        ctx.fill();
      }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    function line(ids, color, width) {
      path(ids);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    for (const e of map.roads) {
      if (e.blocked || (e.from > e.to && e.from[0] === 'g' && e.to[0] === 'g')) continue;
      const main = e.speedKph >= 40;
      line([e.from, e.to], main ? '#cfbfa5' : '#cdd3ca', main ? 4.2 : 2.7);
      line([e.from, e.to], main ? '#fff6d8' : '#fcfcf7', main ? 2.8 : 1.7);
    }
    for (const e of map.roads)
      if (e.blocked) {
        ctx.setLineDash([4, 3]);
        line([e.from, e.to], '#be5146', 3);
        ctx.setLineDash([]);
      }
    ctx.font = '600 10px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#748377';
    for (const [n, title] of [
      ['g12-03', 'GULBERG'],
      ['g07-03', 'GARDEN TOWN'],
      ['g05-11', 'CIVIC CENTRE'],
      ['g02-10', 'CANAL DISTRICT'],
    ])
      if (pts[n]) ctx.fillText(title, ...pts[n]);
    for (const [leg, color] of [
      [route?.toPatient, '#1767cc'],
      [route?.toHospital, '#078b73'],
    ])
      if (leg?.path.length > 1) {
        line(leg.path, 'white', 8);
        line(leg.path, color, 4);
      }
    hits.current = [];
    const elements = [
      ...board.hospitals.map((f) => [f.node, f.label, '#098575', '+']),
      ...board.units.map((u) => [u.node, u.id, u.available ? '#245fc2' : '#6c7394', 'U']),
      ...board.incidents
        .filter((i) => i.node && !['Cancelled', 'Closed'].includes(i.state))
        .map((i) => [i.node, i.id, '#cf5e36', '!']),
    ];
    const used = {};
    for (const [node, label, color, symbol] of elements) {
      const p = pts[node];
      if (!p) continue;
      const x = p[0] + (used[node] || 0) * 13,
        y = p[1];
      used[node] = (used[node] || 0) + 1;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px system-ui';
      ctx.fillText(symbol, x, y + 4);
      hits.current.push({ x, y, node, label });
    }
  }, [w, h, cam, map, board, route]);
  function pick(x, y) {
    const marker = [...hits.current].reverse().find((p) => Math.hypot(x - p.x, y - p.y) < 16);
    const near =
      marker ||
      map.sites
        .map((site) => {
          const [px, py] = project(site);
          return { node: site.id, label: site.label, d: Math.hypot(px - x, py - y) };
        })
        .sort((a, b) => a.d - b.d)[0];
    select(marker || near?.d < 22 ? near : null);
  }
  return (
    <div ref={parent} className="map-wrap">
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="Simulated Lahore network. Use arrow keys to pan and plus or minus to zoom."
        onKeyDown={(e) => {
          if (e.key === '+') zoom(1.35);
          if (e.key === '-') zoom(1 / 1.35);
          const d = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 30], ArrowDown: [0, -30] }[e.key];
          if (d) {
            e.preventDefault();
            camera((c) => ({ ...c, x: c.x + d[0], y: c.y + d[1] }));
          }
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, ox: cam.x, oy: cam.y };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) camera((c) => ({ ...c, x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y }));
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          const r = e.currentTarget.getBoundingClientRect();
          if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5)
            pick(e.clientX - r.left, e.clientY - r.top);
        }}
        onDoubleClick={() => zoom(1.35)}
      />
      <span className="map-label">
        <MapPin width={13} height={13} /> Lahore service area
      </span>
      <div className="map-tools">
        <button aria-label="Zoom in" onClick={() => zoom(1.35)}>
          <Plus width={15} height={15} />
        </button>
        <button aria-label="Zoom out" onClick={() => zoom(1 / 1.35)}>
          <Minus width={15} height={15} />
        </button>
        <button aria-label="Fit network" onClick={() => camera({ scale: 1, x: 0, y: 0 })}>
          <Crosshair width={15} height={15} />
        </button>
      </div>
      {selected && (
        <div className="map-popup">
          <strong>{selected.label}</strong>
          {onChoose && <button onClick={() => onChoose(selected.node)}>Register here</button>}
          <button aria-label="Close map details" onClick={() => select(null)}>
            <X width={13} height={13} />
          </button>
        </div>
      )}
      <span className="map-source">{map.shapes ? 'Street diagram · © OpenStreetMap contributors' : 'Simulated street network'}</span>
    </div>
  );
}
export default function MapCard(props) {
  const [geo, setGeo] = useState(Boolean(props.map.shapes));
  return (
    <Card
      title="Operations map"
      icon={Layers}
      action={
        <button className="link" onClick={() => setGeo(!geo)}>
          {geo ? 'Street diagram' : 'Geographic map'}
        </button>
      }
    >
      {geo ? <Geographic {...props} /> : <StreetCanvas {...props} />}
      <div className="map-legend">
        <span>
          <i className="blue-dot" />
          Ambulance
        </span>
        <span>
          <i className="green-dot" />
          Hospital
        </span>
        <span>
          <i className="amber-dot" />
          Incident
        </span>
        {props.route && <span>Blue to scene · Green to hospital</span>}
      </div>
    </Card>
  );
}
