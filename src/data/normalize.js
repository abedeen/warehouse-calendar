import { canonicalizeEventType } from './activityTypes.js';
import { TODAY, formatDateISO } from './dates.js';

export function parseWhatsAppTimestamp(value, fallbackDate = TODAY, fallbackStart = '09:00', fallbackEnd = '11:00') {
  if (typeof value !== 'string' || !value) return { date: fallbackDate, startTime: fallbackStart, endTime: fallbackEnd };
  const date = value.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] || fallbackDate;
  const match = value.match(/T(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(A\.?M\.?|P\.?M\.?)?/i);
  if (!match) return { date, startTime: fallbackStart, endTime: fallbackEnd };
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = (match[3] || '').replaceAll('.', '').toUpperCase();
  if (meridiem === 'PM' && hour < 12) hour += 12;
  if (meridiem === 'AM' && hour === 12) hour = 0;
  hour = Math.min(21, Math.max(6, hour));
  const startTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const endTime = `${String(Math.min(22, hour + 2)).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return { date, startTime, endTime };
}

export function normalizeActivity(raw, fileName = raw.fileName || `${raw.id || 'activity'}.json`) {
  const type = canonicalizeEventType(raw.type);
  const parsed = parseWhatsAppTimestamp(raw.timestamp, raw.date || TODAY, raw.startTime || '09:00', raw.endTime || '11:00');
  const count = raw.stoneCount !== undefined && raw.stoneCount !== '' ? Number(raw.stoneCount) : Number(raw.pallets);
  const firstLine = String(raw.message || '').split(/\r?\n/).map(line => line.trim()).find(Boolean);
  return {
    ...raw,
    id: raw.id || fileName,
    fileName,
    title: raw.title || firstLine || `${type} activity`,
    type,
    date: raw.date || parsed.date || formatDateISO(new Date()),
    startTime: raw.startTime || parsed.startTime,
    endTime: raw.endTime || parsed.endTime,
    carrier: raw.sender || raw.carrier || 'Warehouse Team',
    pallets: Number.isFinite(count) ? count : 0,
    status: raw.status || (raw.invoice === true ? 'Completed' : raw.invoice === false ? 'Scheduled' : 'In Progress'),
    photos: Array.isArray(raw.photos) ? raw.photos : [],
  };
}
