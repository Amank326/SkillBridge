import { useState } from 'react';
import {
  Sparkles,
  Upload,
  Loader2,
  AlertTriangle,
  Wrench,
  IndianRupee,
  ShieldAlert,
  ArrowRight,
  RotateCcw,
  Camera,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';

export default function AiSmartCheck({ onBookRecommended }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [diagnosis, setDiagnosis] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      const msg = 'Please select a valid JPG, PNG, or WebP photo.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      const msg = 'Photo is too large (max 5 MB). Please choose a smaller image.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setSelectedFile(file);
    setDiagnosis(null);
    setErrorMsg('');

    const reader = new FileReader();
    reader.onloadend = () => {
      setPreviewUrl(String(reader.result || ''));
    };
    reader.readAsDataURL(file);
  };

  const handleReset = () => {
    setSelectedFile(null);
    setPreviewUrl('');
    setDiagnosis(null);
    setErrorMsg('');
  };

  const handleDiagnose = async () => {
    if (!selectedFile) {
      toast.error('Please upload a photo of the problem first.');
      return;
    }

    setAnalyzing(true);
    setErrorMsg('');
    setDiagnosis(null);

    try {
      const formData = new FormData();
      formData.append('image', selectedFile);

      const { data } = await api.post('/ai/diagnose', formData);
      setDiagnosis(data.diagnosis);
      toast.success('AI diagnosis complete!');
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        'Unable to analyze this photo cleanly. Please try a clearer close-up image.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const urgencyColors = {
    High: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
    Medium: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
    Low: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
  };

  return (
    <section
      data-testid="ai-smart-check"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              AI Smart Check
              <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                Vision AI
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Upload a photo of any electrical, plumbing, or appliance issue to identify the fault, temporary fix, estimated INR cost, and best specialist.
            </p>
          </div>
        </div>

        {(selectedFile || diagnosis || errorMsg) && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-3 py-2 rounded-xl transition self-start sm:self-center"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Upload Zone */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4">
          <label className="flex-1 flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500 dark:hover:border-indigo-400 rounded-2xl p-5 text-center cursor-pointer bg-slate-50/70 dark:bg-slate-950/60 transition min-h-[190px]">
            {previewUrl ? (
              <div className="w-full space-y-2">
                <img
                  src={previewUrl}
                  alt="Uploaded issue preview"
                  className="w-full h-40 object-contain rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                />
                <p className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">
                  {selectedFile?.name} • Click to change photo
                </p>
              </div>
            ) : (
              <>
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-3">
                  <Camera className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  Upload Problem Photo
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  JPG, PNG, or WebP (max 5 MB) — e.g. sparking socket, leaking pipe, AC error
                </p>
              </>
            )}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              data-testid="ai-photo-input"
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={handleDiagnose}
            disabled={!selectedFile || analyzing}
            data-testid="ai-diagnose-btn"
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white text-sm font-semibold shadow-sm transition disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {analyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                AI is analyzing the fault...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Diagnose Issue
              </>
            )}
          </button>
        </div>

        {/* Right Column: Loading / Error / Premium Gradient Result Card */}
        <div className="lg:col-span-7 flex">
          {analyzing ? (
            <div className="w-full rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 border border-indigo-500/40 p-8 flex flex-col items-center justify-center text-center text-white min-h-[240px]">
              <div className="w-14 h-14 rounded-2xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center mb-4 animate-pulse">
                <Sparkles className="w-7 h-7 text-indigo-300" />
              </div>
              <p className="text-base font-bold tracking-tight">
                AI is analyzing the fault...
              </p>
              <p className="text-xs text-indigo-200/80 mt-1.5 max-w-sm">
                Inspecting visual damage, identifying safety steps, and estimating repair costs in INR.
              </p>
            </div>
          ) : errorMsg ? (
            <div
              data-testid="ai-error-card"
              className="w-full rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 p-6 flex flex-col justify-between gap-4 min-h-[240px]"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-rose-900 dark:text-rose-200">
                    Diagnosis Could Not Complete
                  </h3>
                  <p className="text-xs sm:text-sm text-rose-700 dark:text-rose-300 mt-1 leading-relaxed">
                    {errorMsg}
                  </p>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleDiagnose}
                  disabled={!selectedFile}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry Diagnosis
                </button>
              </div>
            </div>
          ) : diagnosis ? (
            <div
              data-testid="ai-result-card"
              className="w-full rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 border border-indigo-500/40 p-6 text-white shadow-lg flex flex-col justify-between gap-5 min-h-[240px]"
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                      <Sparkles className="w-3.5 h-3.5" />
                      AI Fault Report
                    </span>
                    <h3 className="text-xl font-bold text-white mt-0.5">
                      {diagnosis.problemName}
                    </h3>
                  </div>

                  <span
                    className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                      urgencyColors[diagnosis.urgency] || urgencyColors.Medium
                    }`}
                  >
                    {diagnosis.urgency} Urgency
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-white/5 border border-white/10">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Suggested Temporary Fix
                  </p>
                  <p className="text-xs sm:text-sm text-slate-200 mt-1 leading-relaxed">
                    {diagnosis.suggestedFix}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-white/5 border border-white/10">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                      <IndianRupee className="w-3.5 h-3.5" />
                      Estimated Cost
                    </p>
                    <p className="text-base font-bold text-white mt-0.5">
                      {diagnosis.estimatedCostInr}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-white/5 border border-white/10">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5" />
                      Recommended Professional
                    </p>
                    <p className="text-base font-bold text-white mt-0.5">
                      {diagnosis.recommendedProfessional}
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onBookRecommended?.(diagnosis.recommendedProfessional)}
                data-testid="book-recommended-pro-btn"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm shadow-md transition"
              >
                <span>Book Recommended Pro ({diagnosis.recommendedProfessional})</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="w-full rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 border border-indigo-500/30 p-6 text-white flex flex-col justify-center items-center text-center min-h-[240px]">
              <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center mb-3 text-indigo-300">
                <Sparkles className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold">Instant AI Fault &amp; Price Estimate</h3>
              <p className="text-xs text-slate-300 mt-1.5 max-w-md leading-relaxed">
                Not sure whether you need an Electrician, Plumber, or Appliance specialist? Upload a photo and click{' '}
                <strong className="text-indigo-300">Diagnose Issue</strong> for an instant report and 1-click booking match.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
