import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  Copy,
  Gift,
  Loader2,
  MapPin,
  Share2,
  Sparkles,
  Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';

export default function CommunityDealsSection({
  centerCoords = { lat: 21.22636, lng: 81.3414 },
  refreshTrigger = 0,
  onJoinedDeal,
}) {
  const { user, updateUser } = useAuth();
  const [deals, setDeals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [joiningId, setJoiningId] = useState(null);
  const [copiedCode, setCopiedCode] = useState('');

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  const loadNearbyDeals = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/group-deals/nearby', {
        params: {
          lat: centerCoords.lat,
          lng: centerCoords.lng,
          radiusMeters: 500,
        },
      });
      setDeals(data.deals || []);
    } catch {
      // Silent fallback if backend busy
    } finally {
      setLoading(false);
    }
  }, [centerCoords.lat, centerCoords.lng]);

  useEffect(() => {
    loadNearbyDeals();
  }, [loadNearbyDeals, refreshTrigger]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current).setView(
      [centerCoords.lat, centerCoords.lng],
      15
    );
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
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // 500m Colony Radius Boundary Circle
    L.circle([centerCoords.lat, centerCoords.lng], {
      radius: 500,
      color: '#4f46e5',
      fillColor: '#6366f1',
      fillOpacity: 0.12,
      weight: 2,
      dashArray: '5, 5',
    }).addTo(group);

    for (const deal of deals) {
      const coords = deal.location?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      const [lng, lat] = coords;
      const houseCount = deal.participants?.length || 1;
      const discount = deal.pricing?.discountPercent || 0;

      const pin = L.divIcon({
        className: 'colony-deal-pin',
        html: `<div style="padding:3px 8px;border-radius:999px;background:#059669;color:#fff;font-size:11px;font-weight:800;border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,0.3);white-space:nowrap;">${houseCount}🏠 ${
          discount > 0 ? `${discount}% OFF` : 'Deal'
        }</div>`,
        iconSize: [72, 24],
        iconAnchor: [36, 12],
      });

      L.marker([lat, lng], { icon: pin })
        .bindPopup(
          `<div style="min-width:170px;">
            <div style="font-weight:700;font-size:13px;">${deal.title}</div>
            <div style="font-size:11px;color:#059669;font-weight:700;">${houseCount} houses joined • ₹${
            deal.pricing?.pricePerHouse || deal.currentPricePerHouse
          }/house</div>
            <div style="font-size:11px;color:#475569;margin-top:2px;">${
              deal.pricing?.countdownText || ''
            }</div>
          </div>`
        )
        .addTo(group);
    }
  }, [deals, centerCoords.lat, centerCoords.lng]);

  const handleJoinDeal = async (deal) => {
    setJoiningId(deal._id);
    try {
      const { data } = await api.post(`/group-deals/${deal._id}/join`, {
        houseAddress: user?.addressText || deal.colonyName,
        coordinates: user?.location?.coordinates || [centerCoords.lng, centerCoords.lat],
      });
      toast.success(data.message || 'Joined Community Deal!');
      if (user && updateUser) {
        updateUser({
          ...user,
          points: Number(user.points || 0) + 5,
          xp: Number(user.xp || 0) + 5,
        });
      }
      loadNearbyDeals();
      onJoinedDeal?.(data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not join Community Deal.');
    } finally {
      setJoiningId(null);
    }
  };

  const getInviteUrl = (deal) => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://skillbridge-alpha-one.vercel.app';
    return `${origin}/customer/dashboard?joinDeal=${deal.inviteCode}`;
  };

  const handleCopyLink = (deal) => {
    const url = getInviteUrl(deal);
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedCode(deal.inviteCode);
    toast.success('Unique Invite Link copied! Share with your colony WhatsApp group.');
    setTimeout(() => setCopiedCode(''), 2000);
  };

  const handleWhatsAppShare = (deal) => {
    const url = getInviteUrl(deal);
    const houseCount = deal.participants?.length || 1;
    const text = `Join my SkillBridge Community Deal for ${deal.serviceCategory} in ${deal.colonyName}! Currently ${houseCount} house(s) joined — join within 500m to unlock up to 30% OFF: ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <section
      data-testid="community-deals-section"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-500 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Happening in Your Colony (500m Community Deals)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Cluster neighbors within 500m: 3–4 houses unlock <strong>15% OFF</strong>, 5+ houses unlock <strong>30% OFF</strong> + extra SkillPoints!
            </p>
          </div>
        </div>
        <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
          {deals.length} Active Deal{deals.length === 1 ? '' : 's'} within 500m
        </span>
      </div>

      {/* Neighborhood Demand Heatmap & 500m Radius Pins */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5">
          <div
            ref={mapContainerRef}
            data-testid="colony-deal-map"
            className="w-full h-72 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden z-0"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-indigo-500" />
            Dashed indigo ring highlights your 500-meter colony eligibility zone.
          </p>
        </div>

        {/* Live Counter + Social Share + QR Cards */}
        <div className="lg:col-span-7 space-y-4">
          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
              Scanning colony deals within 500m...
            </div>
          ) : deals.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
              <Sparkles className="w-7 h-7 text-indigo-500 mx-auto" />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                No Community Deals active in your 500m colony yet!
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click &ldquo;Group Deal&rdquo; on any provider card below to be the Community Leader and earn +15 SkillPoints!
              </p>
            </div>
          ) : (
            deals.map((deal) => {
              const count = deal.participants?.length || 1;
              const pricing = deal.pricing || {};
              const progressPct = Math.min(100, Math.round((count / 5) * 100));
              const inviteUrl = getInviteUrl(deal);

              return (
                <div
                  key={deal._id}
                  data-testid="live-deal-counter"
                  className="rounded-2xl border border-indigo-200 dark:border-indigo-800/70 bg-gradient-to-br from-slate-50 via-white to-indigo-50/40 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950/30 p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-indigo-600 text-white">
                          {count} / 5 Houses Joined
                        </span>
                        <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          {pricing.discountPercent > 0
                            ? `${pricing.discountPercent}% OFF Unlocked`
                            : '0% (Tier 1)'}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {deal.distanceMeters ?? 0}m away
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {deal.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Provider: <strong>{deal.provider?.name}</strong> • ₹
                        <strong>{pricing.pricePerHouse || deal.currentPricePerHouse}</strong>/house{' '}
                        {pricing.discountPercent > 0 && (
                          <span className="line-through text-slate-400 ml-1">
                            ₹{deal.basePrice}
                          </span>
                        )}
                      </p>
                      <p className="text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                        <Gift className="w-3.5 h-3.5 shrink-0" />
                        {pricing.countdownText}
                      </p>
                    </div>

                    {/* Scannable QR Code for Neighbors */}
                    <div className="flex flex-col items-center p-2 rounded-xl bg-white border border-slate-200 shrink-0 self-start">
                      <QRCodeSVG value={inviteUrl} size={68} level="M" />
                      <span className="text-[9px] font-bold text-slate-600 mt-1">
                        {deal.inviteCode}
                      </span>
                    </div>
                  </div>

                  {/* Live Tier Progress Bar */}
                  <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      style={{ width: `${Math.max(12, progressPct)}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500 transition-all duration-500"
                    />
                  </div>

                  {/* Social Share & 1-Click Join */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="share-whatsapp-btn"
                        onClick={() => handleWhatsAppShare(deal)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        Share to WhatsApp Group
                      </button>
                      <button
                        type="button"
                        data-testid="copy-invite-link-btn"
                        onClick={() => handleCopyLink(deal)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-50 transition"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedCode === deal.inviteCode ? 'Copied!' : 'Copy Invite Link'}
                      </button>
                    </div>

                    {deal.hasJoined ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Joined Deal
                      </span>
                    ) : (
                      <button
                        type="button"
                        data-testid="join-deal-btn"
                        disabled={joiningId === deal._id}
                        onClick={() => handleJoinDeal(deal)}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition"
                      >
                        {joiningId === deal._id ? 'Joining...' : 'Join the Deal (+5 pts)'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
