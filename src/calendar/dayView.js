import { ACTIVITY_TYPES, DOCKS, STATUS_STYLES } from '../data/activityTypes.js';
import { formatDateISO, timeToMinutes } from '../data/dates.js';
export function renderDayView(container, events, state, actions) {
  const startHour = 6, endHour = 22, hourHeight = 64;
  const times = Array.from({ length: endHour - startHour }, (_, i) => `<div class="h-16 border-b border-slate-200 pr-3 text-right"><span class="relative -top-2 font-mono text-[11px] text-slate-400">${String(i + startHour).padStart(2, '0')}:00</span></div>`).join('');
  const columns = DOCKS.map(dock => {
    const cards = events.filter(event => (event.dock || 'Dock A1') === dock).map(event => {
      const style = ACTIVITY_TYPES[event.type];
      const start = Math.max(startHour * 60, timeToMinutes(event.startTime));
      const end = Math.min(endHour * 60, timeToMinutes(event.endTime));
      const top = ((start - startHour * 60) / 60) * hourHeight + 2;
      const height = Math.max(44, ((end - start) / 60) * hourHeight - 4);
      return `<button data-open="${escapeAttr(event.fileName)}" style="top:${top}px;height:${height}px" class="absolute left-1.5 right-1.5 overflow-hidden rounded-xl border border-l-4 ${style.border} ${style.card} p-2 text-left shadow-sm">
        <div class="truncate font-mono text-[10px] font-semibold ${style.text}">${escapeHtml(event.fileName)}</div>
        <div class="mt-1 truncate text-xs font-semibold ${style.text}">${escapeHtml(event.title)}</div>
        <div class="mt-1 text-[11px]">${escapeHtml(event.startTime)}–${escapeHtml(event.endTime)} · ${event.pallets} PC's</div>
        <span class="mt-1 inline-block rounded border px-1.5 py-0.5 text-[10px] ${STATUS_STYLES[event.status] || STATUS_STYLES.Scheduled}">${escapeHtml(event.status)}</span>
      </button>`;
    }).join('');
    return `<section class="relative min-w-[210px] flex-1 border-r border-slate-200 last:border-0 timeline-grid-lines" style="height:${(endHour-startHour)*hourHeight}px">${cards}</section>`;
  }).join('');
  container.innerHTML = `<div class="min-w-[1180px]"><div class="sticky top-0 z-10 flex border-b bg-slate-50"><div class="w-20 shrink-0 border-r p-3 text-center text-xs font-bold">Time</div>${DOCKS.map(dock => `<div class="min-w-[210px] flex-1 border-r p-3 text-xs font-bold">${dock}</div>`).join('')}</div><div class="flex"><div class="w-20 shrink-0 border-r bg-slate-50/60 pt-2">${times}</div><div class="flex flex-1">${columns}</div></div></div>`;
  container.querySelectorAll('[data-open]').forEach(button => button.addEventListener('click', () => actions.open(button.dataset.open)));
}
function escapeHtml(value='') { return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])); }
function escapeAttr(value='') { return escapeHtml(value); }
