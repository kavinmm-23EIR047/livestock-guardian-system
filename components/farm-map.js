'use client';
// Leaflet needs the browser, so always load this file through components/map.js.
import { useEffect, useRef } from 'react';
import { CircleMarker, MapContainer, Polygon, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { ago, fmtTime } from '@/lib/format';
import { tr } from '@/lib/i18n';

export const ZONE_STYLE = {
  'Farm boundary': { color: '#1E7F4F', fillOpacity: 0.05, weight: 3 },
  'Zone 1': { color: '#2F6FD0', fillOpacity: 0.1, weight: 2, dashArray: '6 5' },
  'Zone 2': { color: '#0b1f3a', fillOpacity: 0.1, weight: 2, dashArray: '2 5' },
  Restricted: { color: '#B42318', fillOpacity: 0.2, weight: 2 },
};

const colorOf = (a) => (a.missing || a.sensor.outside ? '#B42318' : a.healthStatus === 'Sick' ? '#C77700' : a.sensor.online ? '#F7C52B' : '#7A899C');

function Fit({ points, token }) {
  const map = useMap();
  const done = useRef(null);
  useEffect(() => {
    if (!points.length || done.current === token) return;
    done.current = token; // only when the farm or view changes, so live updates never move the map
    if (points.length === 1) map.setView(points[0], 17);
    else map.fitBounds(points, { padding: [30, 30], maxZoom: 18 });
  }, [map, points, token]);
  return null;
}

function Focus({ animal }) {
  const map = useMap();
  const id = animal?.id;
  useEffect(() => {
    if (animal?.sensor.fix) map.flyTo([animal.sensor.fix.lat, animal.sensor.fix.lng], Math.max(map.getZoom(), 18), { duration: 0.6 });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function Clicks({ onClick }) {
  useMapEvents({ click: (e) => onClick({ lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6) }) });
  return null;
}

/** animals: from /live. zones: geofences. draft: points being drawn. track: [{lat,lng,ts}] movement history. */
export default function FarmMap({ animals = [], zones = [], farms = [], draft, onMapClick, track, focus, onSelect, height = 480, fitKey = '' }) {
  const located = animals.filter((a) => a.sensor?.fix);
  const ll = (p) => [p.lat, p.lng];
  const trackPoints = (track || []).filter((p) => p.lat !== undefined);
  const base = trackPoints.length ? trackPoints.map(ll) : [...zones.flatMap((z) => z.points.map(ll)), ...located.map((a) => ll(a.sensor.fix))];
  const points = base.length ? base : farms.filter((f) => f.lat !== undefined && f.lng !== undefined).map(ll);
  return (
    <MapContainer center={[20.6, 78.9]} zoom={5} preferCanvas style={{ height }} className="rounded-xl">
      <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' />
      <Fit points={points} token={`${fitKey}:${points.length > 0}`} />
      <Focus animal={focus} />
      {onMapClick && <Clicks onClick={onMapClick} />}
      {zones.map((z) => <Polygon key={`${z.id}-${z.kind}`} positions={z.points.map(ll)} pathOptions={ZONE_STYLE[z.kind]} interactive={!onMapClick}><Tooltip sticky>{z.name} ({tr(z.kind)})</Tooltip></Polygon>)}
      {trackPoints.length > 0 && <Polyline positions={trackPoints.map(ll)} pathOptions={{ color: '#2F6FD0', weight: 3 }} />}
      {trackPoints.map((p, i) => <CircleMarker key={p.ts} center={ll(p)} radius={i === trackPoints.length - 1 ? 8 : 3} pathOptions={{ color: '#0b1f3a', weight: i === trackPoints.length - 1 ? 2 : 1, fillColor: i === trackPoints.length - 1 ? '#F7C52B' : '#2F6FD0', fillOpacity: 1 }}><Tooltip>{fmtTime(p.ts)}</Tooltip></CircleMarker>)}
      {located.map((a) => (
        <CircleMarker key={a.id} center={ll(a.sensor.fix)} radius={focus?.id === a.id ? 12 : 8} eventHandlers={{ click: () => onSelect?.(a) }} interactive={!onMapClick}
          pathOptions={{ color: '#0b1f3a', weight: 2, fillColor: colorOf(a), fillOpacity: 1 }}>
          <Tooltip><strong>{a.tag}</strong> {a.name}<br />{a.missing ? tr('Missing') : a.sensor.outside ? tr('Outside boundary') : tr(a.healthStatus)}{a.sensor.zone ? `, ${a.sensor.zone}` : ''}<br />{tr('GPS')}{' '}{ago(a.sensor.fix.ts)}</Tooltip>
        </CircleMarker>
      ))}
      {draft?.length > 0 && <Polygon positions={draft.map(ll)} pathOptions={{ color: '#C77700', weight: 3 }} />}
      {draft?.map((p, i) => <CircleMarker key={i} center={ll(p)} radius={5} pathOptions={{ color: '#C77700', fillColor: '#fff', fillOpacity: 1 }} />)}
    </MapContainer>
  );
}
