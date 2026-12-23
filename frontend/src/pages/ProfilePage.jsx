import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Camera,
  UserCircle,
  Loader2,
  Crosshair,
  BadgeCheck,
  ShieldCheck,
  Upload,
  Wallet,
} from 'lucide-react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { getDashboardByRole } from '../components/ProtectedRoute';
import { PROVIDER_CATEGORY_OPTIONS } from '../constants/categories';
import Navbar from '../components/organisms/Navbar';
import FormField from '../components/molecules/FormField';
import Button from '../components/atoms/Button';
import TrustScoreBadge from '../components/atoms/TrustScoreBadge';
import RewardLevelCard from '../components/molecules/RewardLevelCard';

export default function ProfilePage() {
  const { user, role, updateUser } = useAuth();

  const initialCoords = user?.location?.coordinates || [81.3414, 21.22636];

  const [formData, setFormData] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    addressText: user?.addressText || '',
    lng: initialCoords[0],
    lat: initialCoords[1],
    bio: user?.bio || '',
    profileImage: user?.profileImage || '',
  });

  const [providerService, setProviderService] = useState({
    category: 'Plumber',
    price: '',
    experience: '2',
    description: '',
  });

  const [detecting, setDetecting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingId, setUploadingId] = useState(false);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (role !== 'provider') return;
    const loadService = async () => {
      try {
        const { data } = await api.get('/services/my-profile');
        if (data.service) {
          setProviderService({
            category: data.service.category || 'Plumber',
            price: String(data.service.price ?? ''),
            experience: String(data.service.experience ?? 2),
            description: data.service.description || '',
          });
        }
      } catch {
        // Ignore if provider has no service yet
      }
    };
    loadService();
  }, [role]);

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleDetectLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser.');
      return;
    }

    setDetecting(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setFormData((prev) => ({
          ...prev,
          lat: Number(latitude.toFixed(5)),
          lng: Number(longitude.toFixed(5)),
        }));
        setDetecting(false);
        toast.success('Location coordinates detected!');
      },
      () => {
        setDetecting(false);
        toast.error('Could not detect GPS location.');
      },
      { timeout: 6000 }
    );
  };

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Please select an image smaller than 2 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = async () => {
      setUploadingImage(true);
      setError('');
      try {
        const { data } = await api.post('/auth/upload-profile-image', {
          imageData: reader.result,
        });
        setFormData((prev) => ({ ...prev, profileImage: data.profileImage }));
        updateUser(data.user);
        toast.success('Profile picture updated!');
      } catch (err) {
        const msg = err.response?.data?.message || 'Image upload failed.';
        setError(msg);
        toast.error(msg);
      } finally {
        setUploadingImage(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGovtIdUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      toast.error('Please upload an ID image smaller than 3 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = async () => {
      setUploadingId(true);
      try {
        const { data } = await api.post('/auth/upload-govt-id', {
          imageData: reader.result,
        });
        updateUser(data.user);
        toast.success('Government ID submitted for Blue-Tick approval!');
      } catch (err) {
        toast.error(err.response?.data?.message || 'Government ID upload failed.');
      } finally {
        setUploadingId(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSuccess('');
    setError('');

    try {
      const { data } = await api.put('/auth/profile', {
        name: formData.name,
        phone: formData.phone,
        addressText: formData.addressText,
        bio: formData.bio,
        profileImage: formData.profileImage,
        location: {
          type: 'Point',
          coordinates: [Number(formData.lng), Number(formData.lat)],
        },
      });
      updateUser(data.user);

      if (role === 'provider' && providerService.price) {
        await api.post('/services/profile', {
          category: providerService.category,
          price: Number(providerService.price),
          experience: Number(providerService.experience),
          description: providerService.description,
        });
      }

      setSuccess('Your profile, GPS coordinates, and contact details were updated.');
      toast.success('Profile updated!');
    } catch (err) {
      const msg = err.response?.data?.message || 'Unable to update profile.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <Navbar />

      <motion.main
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="flex-1 max-w-2xl mx-auto px-4 py-10 w-full"
      >
        <Link
          to={getDashboardByRole(role)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </Link>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-8">
          {/* Avatar Upload Header */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-slate-100 dark:border-slate-800">
            <div className="relative w-20 h-20 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 overflow-hidden border border-indigo-100 dark:border-indigo-900">
              {formData.profileImage ? (
                <img
                  src={formData.profileImage}
                  alt={formData.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserCircle className="w-11 h-11" />
              )}
              {uploadingImage && (
                <div className="absolute inset-0 bg-white/80 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400 animate-spin" />
                </div>
              )}
            </div>

            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Profile Settings</h1>
                {user?.isIdentityVerified && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/70">
                    <BadgeCheck className="w-3.5 h-3.5 text-sky-500" />
                    Identity Verified
                  </span>
                )}
                <TrustScoreBadge score={user?.trustScore ?? 80} />
                {role === 'customer' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
                    <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                    Wallet: ₹{user?.walletBalance ?? 0}
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {user?.email} • <span className="capitalize font-medium">{role}</span>
              </p>

              <label className="mt-3 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer transition">
                <Camera className="w-4 h-4" />
                <span>{uploadingImage ? 'Uploading...' : 'Upload Profile Picture'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {success && (
            <div className="mt-5 p-3.5 rounded-xl bg-green-50 dark:bg-emerald-950/50 border border-green-200 dark:border-emerald-800/70 text-green-800 dark:text-emerald-300 text-sm flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {error && (
            <div className="mt-5 p-3.5 rounded-xl bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800/70 text-red-700 dark:text-rose-300 text-sm">
              {error}
            </div>
          )}

          <div className="mt-5">
            <RewardLevelCard user={user} />
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <FormField
              label="Full Name"
              name="name"
              required
              value={formData.name}
              onChange={handleChange}
              placeholder="Your full name"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                label="Contact Number"
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                placeholder="+91 98765 43210"
              />

              <FormField
                label="Address / Area"
                name="addressText"
                value={formData.addressText}
                onChange={handleChange}
                placeholder="Connaught Place, New Delhi"
              />
            </div>

            {/* GeoJSON Location Capture */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  GeoJSON Map Coordinates
                </span>
                <button
                  type="button"
                  onClick={handleDetectLocation}
                  disabled={detecting}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 rounded-lg transition"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  {detecting ? 'Detecting...' : 'Detect My Location'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="text-slate-500 dark:text-slate-400 block mb-1">Latitude</label>
                  <input
                    type="number"
                    step="any"
                    name="lat"
                    value={formData.lat}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="text-slate-500 dark:text-slate-400 block mb-1">Longitude</label>
                  <input
                    type="number"
                    step="any"
                    name="lng"
                    value={formData.lng}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="bio"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                About / Bio
              </label>
              <textarea
                id="bio"
                name="bio"
                rows={2}
                value={formData.bio}
                onChange={handleChange}
                placeholder="Short introduction..."
                className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
              />
            </div>

            {/* Provider Govt ID Verification (Blue Tick) + Skills */}
            {role === 'provider' && (
              <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800 space-y-5">
                <div className="p-4 rounded-xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                      <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      Identity Verification (Blue Tick)
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Status:{' '}
                      <span className="font-semibold capitalize">
                        {user?.identityStatus === 'verified'
                          ? 'Verified ✓'
                          : user?.identityStatus === 'pending'
                          ? 'Pending Admin Review'
                          : 'Not Uploaded'}
                      </span>
                    </p>
                  </div>
                  {!user?.isIdentityVerified && (
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer transition shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingId ? 'Uploading...' : 'Upload Govt ID'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleGovtIdUpload}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                <div className="space-y-4">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Provider Service Details
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Primary Category
                      </label>
                      <select
                        value={providerService.category}
                        onChange={(e) =>
                          setProviderService((prev) => ({
                            ...prev,
                            category: e.target.value,
                          }))
                        }
                        className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
                      >
                        {PROVIDER_CATEGORY_OPTIONS.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Price per Hour (₹)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={providerService.price}
                        onChange={(e) =>
                          setProviderService((prev) => ({
                            ...prev,
                            price: e.target.value,
                          }))
                        }
                        placeholder="499"
                        className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Skills Description
                    </label>
                    <textarea
                      rows={3}
                      value={providerService.description}
                      onChange={(e) =>
                        setProviderService((prev) => ({
                          ...prev,
                          description: e.target.value,
                        }))
                      }
                      placeholder="Describe your certifications, tools, and services offered..."
                      className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="pt-2">
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving Changes...' : 'Save Profile Changes'}
              </Button>
            </div>
          </form>
        </div>
      </motion.main>
    </div>
  );
}
