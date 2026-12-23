import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cpu,
  Plus,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Zap,
  Unlink,
  Copy,
  Activity,
  X,
  Wrench,
  Loader2,
} from 'lucide-react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import toast from 'react-hot-toast';
import api from '../../api/axios';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

const APPLIANCE_PRESETS = {
  'Smart Washing Machine': {
    defaultName: 'Bosch Serie 6 Washer',
    defaultId: 'SB-WM-101',
    manufacturer: 'Bosch HomeConnect',
    category: 'Appliance Repair',
  },
  'Smart AC': {
    defaultName: 'LG Dual Inverter AC',
    defaultId: 'SB-AC-204',
    manufacturer: 'LG ThinQ',
    category: 'AC Repair',
  },
  'Smart RO Purifier': {
    defaultName: 'Aquaguard Aura Smart RO',
    defaultId: 'SB-RO-309',
    manufacturer: 'Eureka Forbes IoT',
    category: 'RO Water Purifier',
  },
  'Smart Fridge': {
    defaultName: 'Samsung Family Hub Fridge',
    defaultId: 'SB-FR-412',
    manufacturer: 'Samsung SmartThings',
    category: 'Appliance Repair',
  },
  'Smart Panel': {
    defaultName: 'Schneider Smart Breaker Panel',
    defaultId: 'SB-EL-508',
    manufacturer: 'Schneider Wiser',
    category: 'Electrician',
  },
};

const STATUS_BADGE = {
  Good: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  'Needs Cleaning':
    'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  Faulty:
    'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  Offline:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const SmartHomeSection = ({ onZeroClickBooking, refreshTrigger = 0 }) => {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [submittingOAuth, setSubmittingOAuth] = useState(false);
  const [simulatingId, setSimulatingId] = useState('');
  const [latestOAuthCreds, setLatestOAuthCreds] = useState(null);

  const [applianceType, setApplianceType] = useState('Smart Washing Machine');
  const [deviceName, setDeviceName] = useState(
    APPLIANCE_PRESETS['Smart Washing Machine'].defaultName
  );
  const [deviceIdInput, setDeviceIdInput] = useState(
    `${APPLIANCE_PRESETS['Smart Washing Machine'].defaultId}-${Math.floor(100 + Math.random() * 899)}`
  );
  const [manufacturer, setManufacturer] = useState(
    APPLIANCE_PRESETS['Smart Washing Machine'].manufacturer
  );
  const [autoBookingEnabled, setAutoBookingEnabled] = useState(true);

  const fetchDevices = useCallback(async () => {
    try {
      const { data } = await api.get('/iot/devices');
      const list = data.devices || [];
      setDevices(list);
      setSelectedDeviceId((prev) => {
        if (prev && list.some((d) => d.deviceId === prev)) return prev;
        return list[0]?.deviceId || '';
      });
    } catch {
      // Silently preserve existing state
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDevices();
  }, [fetchDevices, refreshTrigger]);

  const handleApplianceChange = (nextType) => {
    setApplianceType(nextType);
    const preset = APPLIANCE_PRESETS[nextType] || APPLIANCE_PRESETS['Smart Washing Machine'];
    setDeviceName(preset.defaultName);
    setDeviceIdInput(`${preset.defaultId}-${Math.floor(100 + Math.random() * 899)}`);
    setManufacturer(preset.manufacturer);
  };

  const handleAuthorizeDevice = async (e) => {
    e.preventDefault();
    if (!deviceIdInput.trim() || !deviceName.trim()) {
      toast.error('Enter both Device ID and Device Name.');
      return;
    }
    setSubmittingOAuth(true);
    try {
      const preset = APPLIANCE_PRESETS[applianceType] || {};
      const { data } = await api.post('/iot/oauth/authorize', {
        deviceId: deviceIdInput.trim().toUpperCase(),
        name: deviceName.trim(),
        applianceType,
        manufacturer: manufacturer.trim() || preset.manufacturer || 'Generic IoT',
        serviceCategory: preset.category || 'Appliance Repair',
        autoBookingEnabled,
      });

      toast.success(data.message || 'Smart device authorized via OAuth 2.0!');
      if (data.oauth) {
        setLatestOAuthCreds({
          deviceId: data.device?.deviceId,
          ...data.oauth,
        });
      }
      setShowLinkModal(false);
      await fetchDevices();
      if (data.device?.deviceId) {
        setSelectedDeviceId(data.device.deviceId);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'OAuth device linking failed.');
    } finally {
      setSubmittingOAuth(false);
    }
  };

  const handleSimulate = async (device, mode) => {
    setSimulatingId(`${device.deviceId}:${mode}`);
    try {
      const { data } = await api.post('/iot/simulate', {
        deviceId: device.deviceId,
        mode,
      });
      await fetchDevices();
      setSelectedDeviceId(device.deviceId);

      if (data.zeroClickTriggered && data.autoBooking) {
        const count = data.recommendedExperts?.length || 1;
        toast.success(
          `Critical fault detected! Found ${count} expert${count > 1 ? 's' : ''} & auto-created Pending booking.`,
          { duration: 5000 }
        );
        if (onZeroClickBooking) {
          onZeroClickBooking(data.autoBooking);
        }
      } else {
        toast.success(data.message || 'Telemetry updated.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Simulation failed.');
    } finally {
      setSimulatingId('');
    }
  };

  const handleRevoke = async (device) => {
    try {
      await api.delete(`/iot/devices/${device._id}/revoke`);
      toast.success(`OAuth 2.0 token revoked for ${device.name}`);
      await fetchDevices();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to revoke device.');
    }
  };

  const activeDevice = useMemo(
    () => devices.find((d) => d.deviceId === selectedDeviceId) || devices[0] || null,
    [devices, selectedDeviceId]
  );

  const chartData = useMemo(() => {
    const history = activeDevice?.telemetryHistory || [];
    return {
      labels: history.map((pt) => pt.label),
      datasets: [
        {
          label: 'Usage (hrs/day)',
          data: history.map((pt) => pt.usageHours),
          borderColor: '#6366f1',
          backgroundColor: 'rgba(99, 102, 241, 0.14)',
          borderWidth: 2.5,
          tension: 0.35,
          yAxisID: 'yUsage',
          fill: false,
          pointRadius: 3,
        },
        {
          label: 'Health Score (%)',
          data: history.map((pt) => pt.healthScore),
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.16)',
          borderWidth: 2.5,
          tension: 0.35,
          yAxisID: 'yHealth',
          fill: true,
          pointRadius: 3.5,
        },
      ],
    };
  }, [activeDevice]);

  const chartOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          labels: { boxWidth: 12, usePointStyle: true },
        },
        tooltip: {
          enabled: true,
        },
      },
      scales: {
        yUsage: {
          type: 'linear',
          display: true,
          position: 'left',
          min: 0,
          max: 24,
          title: { display: true, text: 'Usage (hrs)' },
          grid: { drawOnChartArea: false },
        },
        yHealth: {
          type: 'linear',
          display: true,
          position: 'right',
          min: 0,
          max: 100,
          title: { display: true, text: 'Health (%)' },
        },
      },
    }),
    []
  );

  return (
    <section
      data-testid="smart-home-section"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
              <span>My Smart Home</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800">
                <ShieldCheck className="w-3 h-3" />
                OAuth 2.0 + Zero-Click IoT
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Connect smart appliances securely to stream Usage vs Health analytics & auto-book experts on critical fault alerts.
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="link-device-btn"
          onClick={() => setShowLinkModal(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition shrink-0"
        >
          <Plus className="w-4 h-4" />
          Link New Device
        </button>
      </div>

      {/* Latest OAuth 2.0 Bearer Token Banner */}
      {latestOAuthCreds && (
        <div
          data-testid="oauth-token-banner"
          className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3.5 text-xs space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              OAuth 2.0 Device Token Issued for {latestOAuthCreds.deviceId}
            </span>
            <button
              type="button"
              onClick={() => setLatestOAuthCreds(null)}
              className="text-emerald-700 dark:text-emerald-300 hover:opacity-75"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-emerald-800 dark:text-emerald-300">
            Client ID: <code className="font-mono font-semibold">{latestOAuthCreds.clientId}</code> • Scopes:{' '}
            <code className="font-mono">{latestOAuthCreds.scope}</code>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 font-mono text-[11px] break-all">
              Bearer {latestOAuthCreds.accessToken}
            </code>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(latestOAuthCreds.accessToken);
                toast.success('OAuth Bearer token copied!');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
            >
              <Copy className="w-3 h-3" />
              Copy Token
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-10 flex items-center justify-center text-slate-400 text-sm gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading connected smart appliances...
        </div>
      ) : devices.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center space-y-2.5">
          <Cpu className="w-8 h-8 text-indigo-500 mx-auto" />
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
            No Smart Appliances Linked Yet
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Authorize a Smart Washing Machine, Smart AC, or RO Purifier via OAuth 2.0 to monitor live health and test zero-click critical fault bookings.
          </p>
          <button
            type="button"
            onClick={() => setShowLinkModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" />
            Authorize First Smart Device
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Connected Devices List */}
          <div className="lg:col-span-6 space-y-3">
            {devices.map((device) => {
              const isSelected = activeDevice?.deviceId === device.deviceId;
              const badgeCls = STATUS_BADGE[device.status] || STATUS_BADGE.Good;
              return (
                <div
                  key={device._id}
                  data-testid="smart-device-card"
                  onClick={() => setSelectedDeviceId(device.deviceId)}
                  className={`rounded-xl border p-4 cursor-pointer transition space-y-3 ${
                    isSelected
                      ? 'border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/30 dark:bg-indigo-950/20'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {device.name}
                        </h3>
                        <span
                          data-testid="device-status-badge"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${badgeCls}`}
                        >
                          {device.status === 'Faulty' && <AlertTriangle className="w-3 h-3" />}
                          {device.status === 'Good' && <CheckCircle2 className="w-3 h-3" />}
                          {device.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {device.applianceType} • {device.manufacturer} • ID:{' '}
                        <span className="font-mono font-semibold">{device.deviceId}</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      title="Revoke OAuth Access"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRevoke(device);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition"
                    >
                      <Unlink className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 dark:bg-slate-950/60 rounded-lg p-2.5 border border-slate-100 dark:border-slate-800">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">
                        Health
                      </p>
                      <p
                        className={`text-sm font-bold ${
                          device.healthScore < 45
                            ? 'text-rose-600'
                            : device.healthScore < 75
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                        }`}
                      >
                        {device.healthScore}%
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">
                        Usage/Day
                      </p>
                      <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                        {device.usageHoursPerDay} hrs
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">
                        Category
                      </p>
                      <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 truncate pt-0.5">
                        {device.serviceCategory}
                      </p>
                    </div>
                  </div>

                  {device.lastFaultCode && (
                    <div className="rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                      <span className="font-bold">Alert {device.lastFaultCode}:</span>{' '}
                      {device.lastFaultMessage || 'Threshold exceeded'}
                    </div>
                  )}

                  {device.lastAutoBookingId && (
                    <div
                      data-testid="iot-autobooking-pill"
                      className="rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 px-3 py-2 text-xs text-indigo-900 dark:text-indigo-200 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <Wrench className="w-3.5 h-3.5 text-indigo-600" />
                        Auto-Booking: {device.lastAutoBookingId.provider?.name || 'Matched Expert'} (
                        {device.lastAutoBookingId.serviceCategory})
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700 font-bold text-[11px]">
                        {device.lastAutoBookingId.status} • ₹{device.lastAutoBookingId.totalPrice}
                      </span>
                    </div>
                  )}

                  <div
                    className="flex flex-wrap items-center gap-2 pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      data-testid="simulate-fault-btn"
                      disabled={simulatingId === `${device.deviceId}:critical`}
                      onClick={() => handleSimulate(device, 'critical')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold transition"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      {simulatingId === `${device.deviceId}:critical`
                        ? 'Triggering Alert...'
                        : 'Simulate Critical Fault'}
                    </button>
                    <button
                      type="button"
                      disabled={simulatingId === `${device.deviceId}:warning`}
                      onClick={() => handleSimulate(device, 'warning')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800 text-xs font-semibold transition"
                    >
                      Needs Cleaning
                    </button>
                    <button
                      type="button"
                      disabled={simulatingId === `${device.deviceId}:normal`}
                      onClick={() => handleSimulate(device, 'normal')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800 text-xs font-semibold transition"
                    >
                      Healthy Ping
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Chart.js Usage vs Health Analytics */}
          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-indigo-600" />
                  Usage vs Health Analytics (Chart.js)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeDevice?.name} ({activeDevice?.deviceId}) — B2B OEM telemetry feed
                </p>
              </div>
              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                {(activeDevice?.telemetryHistory || []).length} Telemetry Points
              </span>
            </div>

            <div data-testid="iot-usage-health-chart" className="h-64 w-full bg-white dark:bg-slate-900 rounded-xl p-3 border border-slate-200 dark:border-slate-800">
              <Line data={chartData} options={chartOptions} />
            </div>
          </div>
        </div>
      )}

      {/* OAuth 2.0 Device Authorization Modal */}
      {showLinkModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Link Smart Appliance (OAuth 2.0)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLinkModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAuthorizeDevice} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Appliance Type
                </label>
                <select
                  data-testid="oauth-appliance-select"
                  value={applianceType}
                  onChange={(e) => handleApplianceChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {Object.keys(APPLIANCE_PRESETS).map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Device Name
                  </label>
                  <input
                    type="text"
                    required
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Hardware Device ID
                  </label>
                  <input
                    type="text"
                    required
                    value={deviceIdInput}
                    onChange={(e) => setDeviceIdInput(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono uppercase rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Manufacturer Ecosystem
                </label>
                <input
                  type="text"
                  value={manufacturer}
                  onChange={(e) => setManufacturer(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoBookingEnabled}
                  onChange={(e) => setAutoBookingEnabled(e.target.checked)}
                  className="mt-0.5 rounded text-indigo-600"
                />
                <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  <strong>Grant OAuth Scopes:</strong> <code>telemetry:write</code> &{' '}
                  <code>bookings:auto_trigger</code> so critical fault alerts automatically dispatch a Pending booking with top verified experts.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLinkModal(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="confirm-oauth-link-btn"
                  disabled={submittingOAuth}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {submittingOAuth ? 'Authorizing...' : 'Authorize & Link Device'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};

export default SmartHomeSection;
