import { state } from './state/appState.js';
import { ACTIVITY_TYPES, DEFAULT_SELECTED_TYPES } from './data/activityTypes.js';
import { formatDateISO, parseISODate, addDays, getPeriodDateRange, TODAY } from './data/dates.js';
import { selectPeriodActivities } from './data/selectors.js';
import { createFileStore } from './storage/fileStore.js';
import { renderCalendar } from './calendar/render.js';
import { renderFilters, renderShell } from './ui/shell.js';

const app = document.querySelector('#app');
const store = createFileStore();
store.initialize();
renderShell(app);
const $ = selector => document.querySelector(selector);
const calendar = $('#calendar');
let toastTimer;

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.remove('translate-y-20', 'opacity-0');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('translate-y-20', 'opacity-0'), 2600);
}
function visibleActivities() { return selectPeriodActivities(store.listActivities(), state); }
function render() {
  const range = getPeriodDateRange(state.currentDate, state.view);
  const current = state.currentDate;
  $('#date-label').textContent = state.view === 'month'
    ? current.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : state.view === 'week'
      ? `${range.start} – ${range.end}`
      : current.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  document.querySelectorAll('[data-view]').forEach(button => {
    button.className = `view-button rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${button.dataset.view === state.view ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-700'}`;
  });
  renderFilters($('#filters'), state, type => {
    state.selectedTypes.has(type) ? state.selectedTypes.delete(type) : state.selectedTypes.add(type);
    render();
  });
  const activities = visibleActivities();
  const inbound = activities.filter(item => item.type === 'Inward');
  const outbound = activities.filter(item => item.type === 'Outward');
  $('#inbound-count').textContent = inbound.length;
  $('#inbound-pieces').textContent = `${inbound.reduce((sum, item) => sum + item.pallets, 0)} PC's`;
  $('#outbound-count').textContent = outbound.length;
  $('#outbound-pieces').textContent = `${outbound.reduce((sum, item) => sum + item.pallets, 0)} PC's`;
  $('#activity-count').textContent = `Showing ${activities.length} ${activities.length === 1 ? 'activity' : 'activities'}`;
  $('#view-title').textContent = { day: 'Day dock timeline', week: 'Weekly schedule', month: 'Monthly activity overview' }[state.view];
  renderCalendar(calendar, activities, state, { open: openDetail, openDay: iso => { state.currentDate = parseISODate(iso); state.view = 'day'; render(); } });
  window.lucide?.createIcons();
}
function openDetail(fileName) {
  const raw = store.readFile(fileName);
  if (!raw) return;
  const item = JSON.parse(raw);
  state.selectedActivityId = fileName;
  $('#detail-content').innerHTML = `<span class="inline-block rounded border px-2 py-1 text-xs ${ACTIVITY_TYPES[item.type]?.badge || ''}">${escapeHtml(item.type || 'Inward')}</span><h3 class="text-xl font-bold">${escapeHtml(item.title || item.message || 'Activity')}</h3><p class="text-sm text-slate-600">${escapeHtml(item.date || '')} · ${escapeHtml(item.startTime || '')}–${escapeHtml(item.endTime || '')}</p><p class="text-sm"><b>Dock:</b> ${escapeHtml(item.dock || 'Dock A1')}</p><p class="text-sm"><b>Carrier / crew:</b> ${escapeHtml(item.carrier || item.sender || 'Warehouse Team')}</p><p class="text-sm"><b>Stone count:</b> ${Number(item.pallets ?? item.stoneCount) || 0} PC's</p><p class="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm">${escapeHtml(item.notes || item.message || '')}</p><p class="font-mono text-xs text-slate-500">${escapeHtml(fileName)}</p>`;
  $('#detail').classList.remove('translate-x-full');
  $('#detail-backdrop').classList.remove('hidden');
}
function closeDetail() {
  $('#detail').classList.add('translate-x-full');
  $('#detail-backdrop').classList.add('hidden');
  state.selectedActivityId = null;
}
function download(fileName, raw) {
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  const anchor = Object.assign(document.createElement('a'), { href: url, download: fileName });
  anchor.click();
  URL.revokeObjectURL(url);
}
function escapeHtml(value = '') { return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }

$('#today').addEventListener('click', () => { state.currentDate = parseISODate(TODAY); render(); });
$('#prev').addEventListener('click', () => { state.currentDate = state.view === 'day' ? addDays(state.currentDate, -1) : state.view === 'week' ? addDays(state.currentDate, -7) : new Date(state.currentDate.getFullYear(), state.currentDate.getMonth() - 1, 1); render(); });
$('#next').addEventListener('click', () => { state.currentDate = state.view === 'day' ? addDays(state.currentDate, 1) : state.view === 'week' ? addDays(state.currentDate, 7) : new Date(state.currentDate.getFullYear(), state.currentDate.getMonth() + 1, 1); render(); });
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => { state.view = button.dataset.view; render(); }));
$('#reset').addEventListener('click', () => { state.selectedTypes = new Set(DEFAULT_SELECTED_TYPES); render(); toast('Filters reset'); });
const modal = $('#activity-modal');
$('#create').addEventListener('click', () => { const form = $('#activity-form'); form.elements.date.value = formatDateISO(state.currentDate); modal.classList.remove('hidden'); modal.classList.add('flex'); form.elements.title.focus(); });
modal.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => { modal.classList.add('hidden'); modal.classList.remove('flex'); }));
$('#activity-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const activity = Object.fromEntries(form.entries());
  activity.id = String(Date.now());
  activity.pallets = Number(activity.pallets) || 0;
  activity.invoice = false;
  activity.message = `${activity.type.toUpperCase()}\n${activity.title}`;
  const created = store.writeActivity(activity);
  state.selectedTypes.add(created.type);
  state.currentDate = parseISODate(created.date);
  state.view = 'day';
  event.currentTarget.reset();
  modal.classList.add('hidden'); modal.classList.remove('flex');
  render(); toast(`Added ${created.fileName}`);
});
$('#detail-close').addEventListener('click', closeDetail);
$('#detail-backdrop').addEventListener('click', closeDetail);
$('#delete').addEventListener('click', () => {
  if (!state.selectedActivityId) return;
  const fileName = state.selectedActivityId;
  store.deleteActivity(fileName); closeDetail(); render(); toast(`Deleted ${fileName}`);
});
$('#detail-download').addEventListener('click', () => {
  if (!state.selectedActivityId) return;
  download(state.selectedActivityId, store.readFile(state.selectedActivityId));
});
render();
