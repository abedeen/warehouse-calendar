import { getPeriodDateRange } from './dates.js';

export function matchesActivityFilters(activity, state) {
  if (!state.selectedTypes.has(activity.type)) return false;
  const { status = 'ALL', carrier = '', minPallets = 0, customQuery = '' } = state.filters || {};
  if (status !== 'ALL' && activity.status !== status) return false;
  if (carrier && !`${activity.carrier || ''} ${activity.sender || ''}`.toLowerCase().includes(carrier.toLowerCase())) return false;
  if (Number(activity.pallets || 0) < Number(minPallets || 0)) return false;
  if (customQuery) {
    const terms = customQuery.split(',').map(term => term.trim()).filter(Boolean);
    const haystack = JSON.stringify(activity).toLowerCase();
    if (!terms.every(term => haystack.includes(term.toLowerCase()))) return false;
  }
  return true;
}
export function selectPeriodActivities(activities, state) {
  const range = getPeriodDateRange(state.currentDate, state.view);
  return activities.filter(item => item.date >= range.start && item.date <= range.end && matchesActivityFilters(item, state));
}
