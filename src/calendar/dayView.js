import { ACTIVITY_TYPES, DOCKS } from '../data/activityTypes.js';
import { timeToMinutes } from '../data/dates.js';

const DAY_START_HOUR = 0;
const DAY_END_HOUR = 24;
const HOUR_HEIGHT = 64;
const MIN_CARD_HEIGHT = 44;
const MAX_CARD_HEIGHT = 240;

function calculate_movement(event) {
  return Array.isArray(event?.uploaded_files) ? event.uploaded_files.length : 0;
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}

function getDayAnchor(baseDate = new Date()) {
  return new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    0, 0, 0, 0
  );
}

/**
 * Extract endMillisecond from strings formatted like
 * "/photos/1798299551068_1798299558068.mp4" (startMillisecond_endMillisecond).
 */
function extractEndMillisecond(photoPath) {
  if (typeof photoPath !== 'string') return null;

  const fileName = photoPath.split('/').pop()?.replace(/\.[^.]+$/, '') || '';
  const match = fileName.match(/^\d+_(\d+)$/);
  if (!match) return null;

  const endMs = Number(match[1]);
  return Number.isFinite(endMs) ? endMs : null;
}

/**
 * Find the maximum endMillisecond across event.photos and return it as a Date.
 * Falls back to a minimum card-height span when no valid entry exists.
 */
function getDynamicEndDate(event, startMinutes, baseDate = new Date()) {
  const photos = Array.isArray(event?.photos) ? event.photos : [];
  let maxEndMs = -Infinity;

  for (const item of photos) {
    const endMs = extractEndMillisecond(item);
    if (endMs !== null && endMs > maxEndMs) {
      maxEndMs = endMs;
    }
  }

  if (Number.isFinite(maxEndMs)) {
    return new Date(maxEndMs);
  }

  const dayStart = getDayAnchor(baseDate);
  const minMinutes = Math.ceil((MIN_CARD_HEIGHT / HOUR_HEIGHT) * 60);
  const fallbackMinutes = Math.min(DAY_END_HOUR * 60, startMinutes + minMinutes);
  return new Date(dayStart.getTime() + fallbackMinutes * 60 * 1000);
}

/**
 * Trim empty hours before the first activity and after the last activity.
 * Falls back to DAY_START_HOUR..DAY_END_HOUR when there are no events.
 */
function getVisibleHourRange(events) {
  if (!Array.isArray(events) || !events.length) {
    return { startHour: DAY_START_HOUR, endHour: DAY_END_HOUR };
  }

  const startOfDay = DAY_START_HOUR * 60;
  const endOfDay = DAY_END_HOUR * 60;
  const visualMinSpan = ((MIN_CARD_HEIGHT + 4) / HOUR_HEIGHT) * 60;
  let minMinutes = Infinity;
  let maxMinutes = -Infinity;

  for (const event of events) {
    const start = Math.max(startOfDay, Math.min(endOfDay, timeToMinutes(event.startTime || '09:00')));
    const endDate = getDynamicEndDate(event, start);
    const dayStart = getDayAnchor(endDate);
    const rawEnd = (endDate.getTime() - dayStart.getTime()) / 60000;
    const end = Math.min(endOfDay, Math.max(rawEnd, start + visualMinSpan));

    if (start < minMinutes) minMinutes = start;
    if (end > maxMinutes) maxMinutes = end;
  }

  const startHour = Math.max(DAY_START_HOUR, Math.floor(minMinutes / 60));
  const endHour = Math.min(DAY_END_HOUR, Math.max(startHour + 1, Math.ceil(maxMinutes / 60) + 1));

  return { startHour, endHour };
}

/**
 * Convert a returned Date into minutes on the day timeline and compute
 * (and optionally apply) the CSS height declaration.
 */
function applyCardHeightCss(
  endDate,
  startMinutes,
  baseDate = endDate,
  element = null,
  startHour = DAY_START_HOUR,
  endHour = DAY_END_HOUR
) {
  const dayStart = getDayAnchor(baseDate);
  const rawEndMinutes = (endDate.getTime() - dayStart.getTime()) / 60000;
  const clampedEndMinutes = Math.max(
    startHour * 60,
    Math.min(endHour * 60, rawEndMinutes)
  );
  const rawHeight = ((clampedEndMinutes - startMinutes) / 60) * HOUR_HEIGHT - 4;
  const heightPx = Math.round(Math.min(MAX_CARD_HEIGHT, Math.max(MIN_CARD_HEIGHT, rawHeight)));

  if (element) {
    element.style.height = `${heightPx}px`;
  }

  // Match the overlap box to the rendered pixel height (44px + 4px gap = 45 min at 64px/hr)
  const visualSpanMinutes = ((heightPx + 4) / HOUR_HEIGHT) * 60;

  return {
    endMinutes: Math.max(clampedEndMinutes, startMinutes + visualSpanMinutes),
    heightPx,
    css: `height:${heightPx}px;`,
  };
}

/**
 * Return a readable breakdown of the calculation behind the returned Date.
 */
function describeDateCalculation(event, startMinutes, endDate, baseDate = endDate) {
  const dayStart = getDayAnchor(baseDate);
  const startDate = new Date(dayStart.getTime() + startMinutes * 60 * 1000);
  const endValues = (Array.isArray(event?.photos) ? event.photos : [])
    .map(extractEndMillisecond)
    .filter(value => value !== null);
  const addedMinutes = Math.round((endDate.getTime() - startDate.getTime()) / 60000);

  return {
    dayStart: dayStart.toISOString(),
    startDate: startDate.toISOString(),
    extractedEndMs: endValues,
    maxEndMs: endValues.length ? Math.max(...endValues) : null,
    addedMinutes,
    formula: `${startDate.toTimeString().slice(0, 5)} + ${addedMinutes} min = ${endDate.toTimeString().slice(0, 5)}`,
    endDate: endDate.toISOString(),
  };
}

/**
 * Assign overlapping appointments to side-by-side lanes. Each connected group
 * of overlapping time intervals gets its own lane count, so non-overlapping
 * appointments still use the full dock width.
 */
function layoutOverlappingEvents(events, startHour = DAY_START_HOUR, endHour = DAY_END_HOUR) {
  const startOfDay = startHour * 60;
  const endOfDay = endHour * 60;
  const items = events.map(event => {
    const rawStart = timeToMinutes(event.startTime || '09:00');
    const start = Math.max(startOfDay, Math.min(endOfDay, rawStart));
    const endDate = getDynamicEndDate(event, start);
    const { endMinutes, heightPx, css } = applyCardHeightCss(
      endDate,
      start,
      endDate,
      null,
      startHour,
      endHour
    );
    const end = Math.min(endOfDay, endMinutes);

    const calculation = describeDateCalculation(event, start, endDate, endDate);
    return { event, start, end, endDate, heightPx, css, calculation };
  }).filter(item => item.start < endOfDay && item.end > startOfDay)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const clusters = [];
  let cluster = [];
  let clusterEnd = -1;
  for (const item of items) {
    if (cluster.length && item.start >= clusterEnd) {
      clusters.push(cluster);
      cluster = [];
      clusterEnd = -1;
    }
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.end);
  }
  if (cluster.length) clusters.push(cluster);

  const layout = [];
  for (const group of clusters) {
    const laneEnds = [];
    for (const item of group) {
      let lane = laneEnds.findIndex(laneEnd => laneEnd <= item.start);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = item.end;
      item.lane = lane;
    }
    const laneCount = Math.max(1, laneEnds.length);
    for (const item of group) layout.push({ ...item, laneCount });
  }
  return layout;
}

/** Reveal the detail panel immediately, before the async Drive photo fetch starts. */
function showDetailLoadingState() {
  const detail = document.querySelector('#detail');
  const backdrop = document.querySelector('#detail-backdrop');
  const content = document.querySelector('#detail-content');
  if (!detail || !backdrop || !content) return;

  detail.classList.remove('translate-x-full');
  backdrop.classList.remove('hidden');
}

// Capture the click before the async detail handler begins its Drive requests.
document.addEventListener('click', event => {
  if (event.target.closest('[data-open]')) showDetailLoadingState();
}, true);

export function renderDayView(container, events, state, actions) {
  const { startHour, endHour } = getVisibleHourRange(events);
  const hours = Array.from({ length: endHour - startHour }, (_, index) => {
    const label = `${String(index + startHour).padStart(2, '0')}:00`;
    return `<div class="h-16 border-b border-slate-200 pr-3 text-right"><span class="relative -top-2 font-mono text-[11px] text-slate-400">${label}</span></div>`;
  }).join('');

  const docks = [...DOCKS];
  for (const event of events) {
    const dock = String(event.dock || 'Dock').trim() || 'Dock';
    if (!docks.includes(dock)) docks.push(dock);
  }

  const dockColumns = docks.map(dock => {
    const dockEvents = events.filter(event => (String(event.dock || 'Dock').trim() || 'Dock') === dock);
    const cards = layoutOverlappingEvents(dockEvents, startHour, endHour).map(
      ({ event, start, css, lane, laneCount, calculation }) => {
        const style = ACTIVITY_TYPES[event.type] || ACTIVITY_TYPES.Inward;
        const top = ((start - startHour * 60) / 60) * HOUR_HEIGHT + 2;
        const width = `calc(100% / ${laneCount} - 12px)`;
        const left = `calc(${lane * 100 / laneCount}% + 6px)`;
        const laneLabel = laneCount > 1
          ? `<span class="ml-1 rounded bg-white/70 px-1 font-mono text-[9px]">${lane + 1}/${laneCount}</span>`
          : '';

        return `<button type="button" data-open="${escapeHtml(event.fileName)}"
          title="${escapeHtml(`${event.type || 'Activity'} (${calculation.formula})`)}"
          style="top:${top}px;${css}left:${left};width:${width};"
          class="absolute z-[1] overflow-hidden rounded-xl border border-l-4 ${style.border} ${style.card} p-2 text-left shadow-sm hover:z-10 hover:shadow-md focus:z-10 focus:outline-none focus:ring-2 focus:ring-blue-500">
          <div class="flex items-center justify-between gap-1"><span class="truncate font-mono text-[10px] font-semibold ${style.text}">${escapeHtml(style.ui || 'Activity')}</span>${laneLabel}</div>
          <div class="mt-1 truncate text-[11px]">${calculate_movement(event) || 0} Activity</div>
        </button>`;
      }
    ).join('');
    return `<section class="relative min-w-[210px] flex-1 border-r border-slate-200 last:border-0 timeline-grid-lines" style="height:${(endHour - startHour) * HOUR_HEIGHT}px">
      ${cards || '<p class="p-3 text-xs text-slate-400">No activities</p>'}
    </section>`;
  }).join('');

  container.innerHTML = `<div class="min-w-[${80 + docks.length * 210}px]">
    <div class="sticky top-0 z-20 flex border-b ">
      <div class="w-20 shrink-0 border-r p-3 text-center text-xs font-bold">Time</div>
      ${docks.map(dock => `<div class="flex min-w-[210px] flex-1 items-center justify-between border-r p-3 text-xs font-bold last:border-0"><span>${escapeHtml(dock)}</span><span class="ml-2 rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px]">${events.filter(event => (String(event.dock || 'Dock').trim() || 'Dock') === dock).length}</span></div>`).join('')}
    </div>
    <div class="flex"><div class="w-20 shrink-0 border-r bg-slate-50/60 pt-2">${hours}</div><div class="flex flex-1">${dockColumns}</div></div>
  </div>`;

  container.querySelectorAll('[data-open]').forEach(button => {
    button.addEventListener('click', () => actions.open(button.dataset.open));
  });
}