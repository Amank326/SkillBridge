import { useEffect, useRef } from 'react';
import L from 'leaflet';

const CATEGORY_COLORS = {
  Electrician: '#d97706', // Amber
  Plumber: '#0284c7', // Sky Blue
  'AC Repair': '#0891b2', // Cyan
  Tutor: '#4f46e5', // Indigo
  Carpenter: '#ea580c', // Orange
  Cleaner: '#059669', // Emerald
  Painter: '#e11d48', // Rose
  'Appliance Repair': '#7c3aed', // Violet
};

const createColoredPin = (color) =>
  L.divIcon({
    className: 'skillbridge-custom-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${color};border:2.5px solid #ffffff;box-shadow:0 3px 8px rgba(15,23,42,0.35);">
      <div style="width:9px;height:9px;border-radius:50%;background:#ffffff;transform:rotate(45deg);"></div>
    </div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
    popupAnchor: [0, -28],
  });

/**
 * Interactive Leaflet Map showing Customer center + color-coded Nearby Provider Pins.
 * Clicking a pin opens a Popup with Name, Category, Price/hr, Rating, and a "Book Now" button.
 */
export default function ProviderMap({
  center = { lat: 21.22636, lng: 81.3414 },
  providers = [],
  onSelectProvider,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current).setView([center.lat, center.lng], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Customer location marker
    L.circleMarker([center.lat, center.lng], {
      radius: 9,
      color: '#4f46e5',
      fillColor: '#6366f1',
      fillOpacity: 0.95,
      weight: 3,
    })
      .bindPopup('<strong>You are here</strong>')
      .addTo(group);

    const bounds = [[center.lat, center.lng]];

    providers.forEach((prov) => {
      const coords = prov.location?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return;
      const [lng, lat] = coords;
      bounds.push([lat, lng]);

      const ratingLabel =
        prov.totalReviews > 0
          ? `★ ${prov.averageRating.toFixed(1)} (${prov.totalReviews})`
          : 'No reviews yet';

      const isDarkMode = document.documentElement.classList.contains('dark');
      const popupEl = document.createElement('div');
      popupEl.style.minWidth = '195px';
      popupEl.innerHTML = `
        <div style="font-weight:700;font-size:14px;color:${isDarkMode ? '#f1f5f9' : '#0f172a'};margin-bottom:2px;">
          ${prov.name} ${prov.isIdentityVerified ? '<span style="color:#0284c7;">✓</span>' : ''}
        </div>
        <div style="font-size:12px;color:${isDarkMode ? '#818cf8' : '#4f46e5'};font-weight:600;">
          ${prov.category} • ₹${prov.price}/hr
        </div>
        <div style="font-size:11px;color:${isDarkMode ? '#cbd5e1' : '#334155'};margin-top:3px;">
          <span style="color:${isDarkMode ? '#fbbf24' : '#d97706'};font-weight:700;">${ratingLabel}</span>
          ${
            prov.distanceKm !== null && prov.distanceKm !== undefined
              ? ` • ${prov.distanceKm} km away`
              : ''
          }
        </div>
        <div style="font-size:11px;color:${isDarkMode ? '#94a3b8' : '#64748b'};margin-top:2px;">
          ${prov.addressText || ''}
        </div>
      `;

      const actionsRow = document.createElement('div');
      actionsRow.style.cssText = 'margin-top:8px;display:flex;gap:6px;';

      const profileLink = document.createElement('a');
      profileLink.href = `/providers/${prov._id}`;
      profileLink.textContent = 'Profile';
      profileLink.style.cssText =
        `flex:1;text-align:center;padding:6px 8px;border-radius:8px;border:1px solid ${isDarkMode ? '#334155' : '#cbd5e1'};background:${isDarkMode ? '#1e293b' : '#ffffff'};color:${isDarkMode ? '#e2e8f0' : '#334155'};font-size:12px;font-weight:600;text-decoration:none;`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Book Now';
      btn.style.cssText =
        'flex:1;padding:6px 8px;border-radius:8px;border:none;background:#4f46e5;color:#ffffff;font-size:12px;font-weight:600;cursor:pointer;';
      btn.onclick = () => onSelectProvider?.(prov);

      actionsRow.appendChild(profileLink);
      actionsRow.appendChild(btn);
      popupEl.appendChild(actionsRow);

      const pinColor = CATEGORY_COLORS[prov.category] || '#4f46e5';
      L.marker([lat, lng], { icon: createColoredPin(pinColor) })
        .bindPopup(popupEl)
        .addTo(group);
    });

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    } else {
      map.setView([center.lat, center.lng], 13);
    }
  }, [center.lat, center.lng, providers, onSelectProvider]);

  return (
    <div
      ref={containerRef}
      className="w-full h-72 sm:h-80 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden z-10"
    />
  );
}
