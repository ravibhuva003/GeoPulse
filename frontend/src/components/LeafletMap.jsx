import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Maximize2 } from 'lucide-react';
import { formatAccuracy, formatCoord, formatDateTime } from '../utils/formatters';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPopupContent(session) {
  const label = session.displayName
    ? `${escapeHtml(session.displayName)} (${escapeHtml(session.sessionId)})`
    : escapeHtml(session.sessionId);
  const desc = escapeHtml(session.link?.description || 'Location session');

  return `
    <div style="min-width:210px;font-family:system-ui,sans-serif;font-size:12px;line-height:1.45;color:#0f172a;">
      <div style="font-weight:700;font-size:13px;margin-bottom:4px;color:#1d4ed8;">${label}</div>
      <div style="color:#475569;margin-bottom:8px;">${desc}</div>
      <div style="display:grid;grid-template-columns:auto 1fr;gap:3px 10px;">
        <span style="color:#64748b;">Latitude:</span>
        <span style="font-family:monospace;font-weight:600;">${formatCoord(session.latitude)}</span>
        <span style="color:#64748b;">Longitude:</span>
        <span style="font-family:monospace;font-weight:600;">${formatCoord(session.longitude)}</span>
        <span style="color:#64748b;">Accuracy:</span>
        <span>${formatAccuracy(session.accuracy)}</span>
        <span style="color:#64748b;">Status:</span>
        <span style="text-transform:capitalize;font-weight:600;color:${
          session.sharingStatus === 'active' ? '#059669' : '#64748b'
        };">${escapeHtml(session.sharingStatus)}</span>
        <span style="color:#64748b;">Updated:</span>
        <span>${escapeHtml(formatDateTime(session.lastUpdatedAt))}</span>
      </div>
    </div>
  `;
}

export function LeafletMap({
  sessions = [],
  selectedSessionId = null,
  onSelectSession,
  heightClass = 'h-[420px]',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef(new Map());
  const hasAutoFittedRef = useRef(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [20, 0],
      zoom: 2,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const activeIds = new Set(sessions.map((s) => s.sessionId));

    // Remove markers no longer in list
    for (const [id, entry] of layersRef.current.entries()) {
      if (!activeIds.has(id)) {
        entry.marker.remove();
        entry.circle.remove();
        layersRef.current.delete(id);
      }
    }

    const pulseIcon = L.divIcon({
      className: 'custom-pulse-marker',
      html: '<div class="pulse-dot-wrapper"><div class="pulse-ring"></div><div class="pulse-core"></div></div>',
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -12],
    });

    const coords = [];

    for (const session of sessions) {
      if (typeof session.latitude !== 'number' || typeof session.longitude !== 'number') {
        continue;
      }

      const latLng = [session.latitude, session.longitude];
      coords.push(latLng);
      const radius = Math.max(Number(session.accuracy) || 10, 5);
      const popupHtml = buildPopupContent(session);

      const existing = layersRef.current.get(session.sessionId);
      if (existing) {
        existing.marker.setLatLng(latLng);
        existing.marker.setPopupContent(popupHtml);
        existing.circle.setLatLng(latLng);
        existing.circle.setRadius(radius);
      } else {
        const circle = L.circle(latLng, {
          radius,
          color: '#2563eb',
          fillColor: '#3b82f6',
          fillOpacity: 0.14,
          weight: 1.5,
        }).addTo(map);

        const marker = L.marker(latLng, { icon: pulseIcon })
          .addTo(map)
          .bindPopup(popupHtml);

        marker.on('click', () => {
          onSelectSession?.(session.sessionId);
        });

        layersRef.current.set(session.sessionId, { marker, circle });
      }
    }

    if (coords.length > 0 && !hasAutoFittedRef.current) {
      hasAutoFittedRef.current = true;
      if (coords.length === 1) {
        map.setView(coords[0], 15);
      } else {
        map.fitBounds(L.latLngBounds(coords), { padding: [45, 45], maxZoom: 15 });
      }
    }
  }, [sessions, onSelectSession]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedSessionId) return;
    const entry = layersRef.current.get(selectedSessionId);
    if (entry) {
      const pos = entry.marker.getLatLng();
      map.flyTo(pos, Math.max(map.getZoom(), 15), { duration: 0.6 });
      entry.marker.openPopup();
    }
  }, [selectedSessionId]);

  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map) return;
    const coords = sessions
      .filter((s) => typeof s.latitude === 'number' && typeof s.longitude === 'number')
      .map((s) => [s.latitude, s.longitude]);
    if (coords.length === 0) return;
    if (coords.length === 1) {
      map.flyTo(coords[0], 15, { duration: 0.5 });
    } else {
      map.fitBounds(L.latLngBounds(coords), { padding: [45, 45], maxZoom: 15 });
    }
  };

  return (
    <div className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900`}>
      <div ref={containerRef} className="w-full h-full" />
      {sessions.length > 0 && (
        <button
          type="button"
          onClick={handleFitAll}
          title="Fit all active markers"
          className="absolute top-3 right-3 z-[400] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-200 text-xs font-medium shadow border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          Fit All ({sessions.length})
        </button>
      )}
      {sessions.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-[350] flex items-center justify-center bg-slate-900/5 dark:bg-slate-950/35 backdrop-blur-[1px]">
          <div className="px-4 py-2.5 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 shadow-sm text-sm text-slate-600 dark:text-slate-300">
            No active consenting location sessions yet
          </div>
        </div>
      )}
    </div>
  );
}
