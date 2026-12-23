import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Clock,
  Crosshair,
  Fuel,
  Leaf,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Route,
  Zap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';

const createNumberedStopPin = (stopNumber, isEmergency) =>
  L.divIcon({
    className: 'skillbridge-route-stop-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50%;background:${
      isEmergency ? '#e11d48' : '#4f46e5'
    };color:#ffffff;font-weight:800;font-size:12px;border:2.5px solid #ffffff;box-shadow:0 3px 10px rgba(15,23,42,0.4);">
      ${stopNumber}
    </div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
  });

export default function ProviderRouteMap({ bookingsRefreshKey }) {
  const [routeData, setRouteData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [gpsCoords, setGpsCoords] = useState(null);

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  const fetchOptimizedRoute = useCallback(
    async (coordsOverride = gpsCoords) => {
      setLoading(true);
      try {
        const params = { allAccepted: 'true' };
        if (coordsOverride) {
          params.lat = coordsOverride.lat;
          params.lng = coordsOverride.lng;
        }
        const { data } = await api.get('/provider/optimize-route', { params });
        setRouteData(data);
      } catch (err) {
        toast.error(err.response?.data?.message || 'Unable to compute optimal route.');
      } finally {
        setLoading(false);
      }
    },
    [gpsCoords]
  );

  useEffect(() => {
    fetchOptimizedRoute();
  }, [fetchOptimizedRoute, bookingsRefreshKey]);

  const handleUseGpsOrigin = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is unavailable in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        setGpsCoords(coords);
        fetchOptimizedRoute(coords);
        toast.success('Recalculated route from your live GPS location!');
      },
      () => {
        toast.error('Could not read GPS location. Using saved profile coordinates.');
      },
      { timeout: 6000 }
    );
  };

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current).setView([21.22636, 81.3414], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    setTimeout(() => map.invalidateSize(), 180);

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [loading]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || !routeData) return;

    group.clearLayers();
    const { origin, stops = [], polyline = [] } = routeData;

    if (origin) {
      L.circleMarker([origin.lat, origin.lng], {
        radius: 9,
        color: '#059669',
        fillColor: '#10b981',
        fillOpacity: 1,
        weight: 3,
      })
        .bindPopup('<strong>Start: Provider Location</strong>')
        .addTo(group);
    }

    if (polyline.length >= 2) {
      L.polyline(polyline, {
        color: '#4f46e5',
        weight: 4,
        opacity: 0.9,
        dashArray: '8, 6',
      }).addTo(group);
    }

    const bounds = origin ? [[origin.lat, origin.lng]] : [];
    for (const stop of stops) {
      const lat = stop.coordinates?.lat;
      const lng = stop.coordinates?.lng;
      if (lat === undefined || lng === undefined) continue;
      bounds.push([lat, lng]);

      L.marker([lat, lng], {
        icon: createNumberedStopPin(stop.stopOrder, stop.isEmergency),
      })
        .bindPopup(
          `<div style="min-width:170px;">
            <div style="font-weight:700;font-size:13px;">#${stop.stopOrder} ${stop.customerName}</div>
            <div style="font-size:11px;color:#4f46e5;font-weight:600;">ETA: ${stop.etaFormatted} (${stop.legDistanceKm} km)</div>
            <div style="font-size:11px;color:#475569;">${stop.address}</div>
          </div>`
        )
        .addTo(group);
    }

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], 13);
    }
    setTimeout(() => map.invalidateSize(), 120);
  }, [routeData]);

  const analytics = routeData?.analytics || {};
  const stops = routeData?.stops || [];

  return (
    <section
      data-testid="daily-route-plan-section"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Route className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Daily Route Plan &amp; Smart Dispatch
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Engine: <code>{routeData?.routingEngine || 'nearest-neighbor-heuristic'}</code> • Automatically sequences Accepted visits &amp; recalculates ETAs on emergencies.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleUseGpsOrigin}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold transition"
          >
            <Crosshair className="w-3.5 h-3.5" />
            Use Live GPS
          </button>
          <button
            type="button"
            data-testid="reoptimize-route-btn"
            onClick={() => fetchOptimizedRoute()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold shadow-sm transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Optimize Route
          </button>
        </div>
      </div>

      {/* Sustainability Analytics Banner */}
      <div
        data-testid="sustainability-report"
        className="rounded-2xl bg-gradient-to-r from-emerald-50 via-white to-teal-50 dark:from-emerald-950/50 dark:via-slate-900 dark:to-teal-950/40 border border-emerald-200 dark:border-emerald-800/70 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Leaf className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Sustainability &amp; Fuel Analytics
            </p>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
              {analytics.summaryHeadline ||
                `Today you saved ${analytics.distanceSavedKm || 0}km of travel and ₹${
                  analytics.fuelSavedInr || 0
                } in fuel using Smart Routing!`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs font-bold">
          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300">
            <Fuel className="w-3.5 h-3.5" />
            Saved ₹{analytics.fuelSavedInr ?? 0}
          </span>
          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-teal-700 dark:text-teal-300">
            <Leaf className="w-3.5 h-3.5" />
            {analytics.co2SavedKg ?? 0} kg CO₂ cut
          </span>
        </div>
      </div>

      {loading && !routeData ? (
        <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          Computing shortest route sequence &amp; traffic ETAs...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Interactive Polyline Route Map */}
          <div className="lg:col-span-7">
            <div
              ref={mapContainerRef}
              data-testid="provider-route-polyline-map"
              className="w-full h-80 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden z-0"
            />
          </div>

          {/* Sequenced Stops & ETAs */}
          <div className="lg:col-span-5 space-y-3 max-h-80 overflow-y-auto pr-1">
            {stops.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No Accepted physical visits queued right now. Accept customer bookings to see your optimal polyline route &amp; ETAs!
              </div>
            ) : (
              stops.map((stop) => (
                <div
                  key={stop.bookingId}
                  data-testid={`route-stop-card-${stop.stopOrder}`}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    stop.isEmergency
                      ? 'border-rose-300 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-6 h-6 rounded-full text-white text-xs font-extrabold flex items-center justify-center shrink-0 ${
                          stop.isEmergency ? 'bg-rose-600' : 'bg-indigo-600'
                        }`}
                      >
                        {stop.stopOrder}
                      </span>
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          {stop.customerName}
                          {stop.isEmergency && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">
                              <Zap className="w-2.5 h-2.5" />
                              URGENT
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold">
                          {stop.serviceCategory} • {stop.timeSlot}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-lg border border-emerald-200 dark:border-emerald-800">
                        <Clock className="w-3 h-3" />
                        ETA {stop.etaFormatted}
                      </span>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>{stop.address}</span>
                  </p>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                    <span>
                      {stop.legDistanceKm} km • ~{stop.legTravelMinutes} min ({stop.trafficLevel})
                    </span>
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${stop.coordinates.lat},${stop.coordinates.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      <Navigation className="w-3 h-3" />
                      Navigate
                    </a>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
