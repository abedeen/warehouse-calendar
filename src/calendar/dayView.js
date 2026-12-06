import { ACTIVITY_TYPES, DOCKS } from '../data/activityTypes.js';
import { timeToMinutes } from '../data/dates.js';

const DAY_START_HOUR = 6;
const DAY_END_HOUR = 22;
const HOUR_HEIGHT = 64;

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}

/**
 * Assign overlapping appointments to side-by-side lanes. Each connected group
 * of overlapping time intervals gets its own lane count, so non-overlapping
 * appointments still use the full dock width.
 */
function layoutOverlappingEvents(events) {
  const startOfDay = DAY_START_HOUR * 60;
  const endOfDay = DAY_END_HOUR * 60;
  const items = events.map(event => {
    const rawStart = timeToMinutes(event.startTime || '09:00');
    const rawEnd = timeToMinutes(event.endTime || '11:00');
    const start = Math.max(startOfDay, Math.min(endOfDay, rawStart));
    const end = Math.max(start + 15, Math.min(endOfDay, rawEnd));
    return { event, start, end };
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
  content.innerHTML = `
    <div role="status" aria-live="polite" class="flex min-h-40 flex-col items-center justify-center gap-3 text-sm text-slate-600">
      <span aria-hidden="true" class="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600"></span>
      <span>Loading activity and photos from Google Drive…</span>
    </div>`;

  // openDetail() writes its own loading placeholder before awaiting the photo
  // requests. Restore the spinner after that synchronous update, but only if
  // the detail content is still in its loading state.
  setTimeout(() => {
    if (content.textContent.includes('Loading data and images')) {
      content.innerHTML = `
        <div role="status" aria-live="polite" class="flex min-h-40 flex-col items-center justify-center gap-3 text-sm text-slate-600">
          <span aria-hidden="true" class="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600"></span>
          <span>Loading activity and photos from Google Drive…</span>
        </div>`;
    }
  }, 0);
}

// Capture the click before the async detail handler begins its Drive requests.
document.addEventListener('click', event => {
  if (event.target.closest('[data-open]')) showDetailLoadingState();
}, true);

export function renderDayView(container, events, state, actions) {
  const hours = Array.from({ length: DAY_END_HOUR - DAY_START_HOUR }, (_, index) => {
    const label = `${String(index + DAY_START_HOUR).padStart(2, '0')}:00`;
    return `<div class="h-16 border-b border-slate-200 pr-3 text-right"><span class="relative -top-2 font-mono text-[11px] text-slate-400">${label}</span></div>`;
  }).join('');

  const docks = [...DOCKS];
  for (const event of events) {
    const dock = String(event.dock || 'Dock').trim() || 'Dock';
    if (!docks.includes(dock)) docks.push(dock);
  }

  const dockColumns = docks.map(dock => {
    const dockEvents = events.filter(event => (String(event.dock || 'Dock').trim() || 'Dock') === dock);
    const cards = layoutOverlappingEvents(dockEvents).map(({ event, start, end, lane, laneCount }) => {
      const style = ACTIVITY_TYPES[event.type] || ACTIVITY_TYPES.Inward;
      const top = ((start - DAY_START_HOUR * 60) / 60) * HOUR_HEIGHT + 2;
      const height = Math.max(44, ((end - start) / 60) * HOUR_HEIGHT - 4);
      const width = `calc(100% / ${laneCount} - 12px)`;
      const left = `calc(${lane * 100 / laneCount}% + 6px)`;
      const laneLabel = laneCount > 1 ? `<span class="ml-1 rounded bg-white/70 px-1 font-mono text-[9px]">${lane + 1}/${laneCount}</span>` : '';

      return `<button type="button" data-open="${escapeHtml(event.fileName)}"
        title="${escapeHtml(event.type || 'Activity')}"
        style="top:${top}px;height:${height}px;left:${left};width:${width};"
        class="absolute z-[1] overflow-hidden rounded-xl border border-l-4 ${style.border} ${style.card} p-2 text-left shadow-sm hover:z-10 hover:shadow-md focus:z-10 focus:outline-none focus:ring-2 focus:ring-blue-500">
        <div class="flex items-center justify-between gap-1"><span class="truncate font-mono text-[10px] font-semibold ${style.text}">${escapeHtml(event.type || 'Activity')}</span>${laneLabel}</div>
        <div class="mt-1 truncate text-[11px]">${Number(event.pallets) || 0} PC's</div>
      </button>`;
    }).join('');

    return `<section class="relative min-w-[210px] flex-1 border-r border-slate-200 last:border-0 timeline-grid-lines" style="height:${(DAY_END_HOUR - DAY_START_HOUR) * HOUR_HEIGHT}px">
      ${cards || '<p class="p-3 text-xs text-slate-400">No activities</p>'}
    </section>`;
  }).join('');

  container.innerHTML = `<div class="min-w-[${80 + docks.length * 210}px]">
    <div class="sticky top-0 z-20 flex border-b border-slate-200 bg-slate-50">
      <div class="w-20 shrink-0 border-r p-3 text-center text-xs font-bold">Time</div>
      ${docks.map(dock => `<div class="flex min-w-[210px] flex-1 items-center justify-between border-r p-3 text-xs font-bold last:border-0"><span>${escapeHtml(dock)}</span><span class="ml-2 rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px]">${events.filter(event => (String(event.dock || 'Dock').trim() || 'Dock') === dock).length}</span></div>`).join('')}
    </div>
    <div class="flex"><div class="w-20 shrink-0 border-r bg-slate-50/60 pt-2">${hours}</div><div class="flex flex-1">${dockColumns}</div></div>
  </div>`;

  container.querySelectorAll('[data-open]').forEach(button => {
    button.addEventListener('click', () => actions.open(button.dataset.open));
  });
}
