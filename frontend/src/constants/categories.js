import {
  Wrench,
  Zap,
  Hammer,
  GraduationCap,
  Sparkles,
  Paintbrush,
  Wind,
  Settings,
  LayoutGrid,
  Video,
} from 'lucide-react';

export const SERVICE_CATEGORIES = [
  { name: 'All', icon: LayoutGrid },
  { name: 'Plumber', icon: Wrench },
  { name: 'Electrician', icon: Zap },
  { name: 'Remote Support', icon: Video },
  { name: 'Carpenter', icon: Hammer },
  { name: 'Tutor', icon: GraduationCap },
  { name: 'Cleaner', icon: Sparkles },
  { name: 'Painter', icon: Paintbrush },
  { name: 'AC Repair', icon: Wind },
  { name: 'Appliance Repair', icon: Settings },
];

export const PROVIDER_CATEGORY_OPTIONS = SERVICE_CATEGORIES.filter(
  (cat) => cat.name !== 'All'
).map((cat) => cat.name);

export const TIME_SLOT_DETAILS = [
  { label: '09:00 AM - 11:00 AM', startHour: 9, endHour: 11 },
  { label: '11:00 AM - 01:00 PM', startHour: 11, endHour: 13 },
  { label: '02:00 PM - 04:00 PM', startHour: 14, endHour: 16 },
  { label: '04:00 PM - 06:00 PM', startHour: 16, endHour: 18 },
  { label: '06:00 PM - 08:00 PM', startHour: 18, endHour: 20 },
  { label: '10:00 PM - 12:00 AM', startHour: 22, endHour: 24 },
];

export const TIME_SLOTS = TIME_SLOT_DETAILS.map((s) => s.label);

export function formatHourLabel(hour) {
  const h = Number(hour);
  if (h === 0 || h === 24) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

export const STATUS_STYLES = {
  Pending: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  Accepted: 'bg-blue-100 text-blue-800 border-blue-200',
  'In Progress': 'bg-purple-100 text-purple-800 border-purple-200',
  Completed: 'bg-green-100 text-green-800 border-green-200',
  Rejected: 'bg-rose-100 text-rose-800 border-rose-200',
  Cancelled: 'bg-red-100 text-red-800 border-red-200',
};

export const ESCROW_STYLES = {
  Pending: 'bg-slate-100 text-slate-700 border-slate-200',
  Paid: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Cash_Pending: 'bg-orange-100 text-orange-800 border-orange-200',
  Held_in_Escrow: 'bg-amber-50 text-amber-800 border-amber-200',
  Released: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Refunded: 'bg-rose-50 text-rose-700 border-rose-200',
};
