export const getToday = () => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  
  return `${year}-${month}-${day}`;
};

export const TODAY = getToday(); //'2026-10-20';
export function formatDateISO(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function parseISODate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}
export function addDays(date, amount) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}
export function getMondayOfWeek(date) {
  const result = new Date(date);
  const day = result.getDay();
  result.setDate(result.getDate() - day + (day === 0 ? -6 : 1));
  return result;
}
export function getPeriodDateRange(date, view) {
  if (view === 'day') {
    const iso = formatDateISO(date);
    return { start: iso, end: iso, days: [new Date(date)] };
  }
  if (view === 'week') {
    const monday = getMondayOfWeek(date);
    const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
    return { start: formatDateISO(days[0]), end: formatDateISO(days[6]), days };
  }
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const days = Array.from({ length: last.getDate() }, (_, index) => addDays(first, index));
  return { start: formatDateISO(first), end: formatDateISO(last), days };
}
export function timeToMinutes(value = '00:00') {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}
export function getDurationHours(start, end) {
  return Math.max(0.5, (timeToMinutes(end) - timeToMinutes(start)) / 60);
}
