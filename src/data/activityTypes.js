export const ACTIVITY_TYPES = {
  // Inward: { label: 'Inward', dot: 'bg-sky-500', border: 'border-l-sky-600', card: 'bg-sky-100 hover:bg-sky-200', text: 'text-sky-950', badge: 'bg-sky-100 text-sky-900 border-sky-300' },
  // Outward: { label: 'Outward', dot: 'bg-teal-500', border: 'border-l-teal-600', card: 'bg-teal-100 hover:bg-teal-200', text: 'text-teal-950', badge: 'bg-teal-100 text-teal-900 border-teal-300' },
  // 'Asset Out': { label: 'Asset Out', dot: 'bg-amber-500', border: 'border-l-amber-500', card: 'bg-amber-50 hover:bg-amber-100', text: 'text-amber-950', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  Photos: { ui:'Car / truck' ,label: 'Photos', dot: 'bg-fuchsia-500', border: 'border-l-fuchsia-600', card: 'bg-fuchsia-100 hover:bg-fuchsia-200', text: 'text-fuchsia-950', badge: 'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-300' },
  Skip: { ui:'Person', label: 'Skip', dot: 'bg-slate-500', border: 'border-l-slate-500', card: 'bg-slate-100 hover:bg-slate-200', text: 'text-slate-900', badge: 'bg-slate-200 text-slate-800 border-slate-300' },
  PHOTOS: { ui:'Car / truck' ,label: 'Photos', dot: 'bg-fuchsia-500', border: 'border-l-fuchsia-600', card: 'bg-fuchsia-100 hover:bg-fuchsia-200', text: 'text-fuchsia-950', badge: 'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-300' },
  SKIP: { ui:'Person', label: 'Skip', dot: 'bg-slate-500', border: 'border-l-slate-500', card: 'bg-slate-100 hover:bg-slate-200', text: 'text-slate-900', badge: 'bg-slate-200 text-slate-800 border-slate-300' },
};
export const EVENT_TYPES = Object.keys(ACTIVITY_TYPES);
export const DEFAULT_SELECTED_TYPES = ['Inward', 'Outward', 'Asset Out', 'Photos'];
export const DOCKS = ['Dock'];
export const STATUS_STYLES = {
  Scheduled: 'bg-slate-100 text-slate-700 border-slate-200',
  'In Progress': 'bg-blue-100 text-blue-800 border-blue-200',
  Completed: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Delayed: 'bg-rose-100 text-rose-800 border-rose-200',
};
export function canonicalizeEventType(raw) {
  const value = String(raw || '').trim().toLowerCase().replace(/[_-]/g, ' ');
  if (['inward', 'in ward', 'inbound'].includes(value)) return 'Inward';
  if (['outward', 'out ward', 'outbound'].includes(value)) return 'Outward';
  if (['asset out', 'assetout'].includes(value)) return 'Asset Out';
  if (['photo', 'photos'].includes(value)) return 'Photos';
  if (value === 'skip') return 'Skip';
  return 'Inward';
}
