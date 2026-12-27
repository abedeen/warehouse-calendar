import { ACTIVITY_TYPES } from '../data/activityTypes.js';
import { addDays, formatDateISO, getMondayOfWeek } from '../data/dates.js';
export function renderMonthView(container, events, state, actions) {
  const year = state.currentDate.getFullYear(), month = state.currentDate.getMonth();
  const first = new Date(year, month, 1), start = getMondayOfWeek(first);
  const last = new Date(year, month + 1, 0);
  const count = first.getDay() === 0 || (first.getDay() === 6 && last.getDate() >= 30) ? 42 : 35;
  const headers = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const cells = Array.from({ length: count }, (_, index) => {
    const date = addDays(start, index), iso = formatDateISO(date);
    const daily = events.filter(event => event.date === iso);
    const inward = daily.filter(event => event.type === 'Inward');
    const outward = daily.filter(event => event.type === 'Outward');
    const pieces = list => list.reduce((sum, item) => sum + item.pallets, 0);
    const other = ['Asset Out','Photos','Skip'].map(type => {
      const items = daily.filter(event => event.type === type);
      if (!items.length) return '';
      const style = ACTIVITY_TYPES[type];
      //console.log(style.label)
      return `<div class="mt-1 flex justify-between rounded border px-1.5 py-1 text-[10px] ${style.badge}"><span>${style.ui}</span><b> : ${items.length}  </b></div>`;
    }).join('');
return `<button data-day="${iso}" class="min-h-[120px] border-b border-r p-2 text-left hover:bg-blue-50 ${date.getMonth() !== month ? 'bg-slate-50 text-slate-400' : 'bg-white'}"><div class="flex items-center justify-between"><span class="font-semibold">${date.getDate()}</span>${daily.length ? `<span class="text-[10px] text-slate-500">${daily.length}</span>` : ''}</div>${inward.length ? `<div class="mt-2 flex items-center justify-between rounded border border-blue-200 bg-blue-50 px-1.5 py-1 text-blue-700 text-[10px]">
      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-lucide="truck" aria-hidden="true" class="lucide lucide-truck w-3.5 h-3.5 text-blue-600 shrink-0"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"></path><path d="M15 18H9"></path><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"></path><circle cx="17" cy="18" r="2"></circle><circle cx="7" cy="18" r="2"></circle></svg>
      <b>${inward.length} / ${pieces(inward)} PC's</b></div>` : ''}${outward.length ? `<div class="mt-1 flex items-center justify-between rounded border border-emerald-200 bg-emerald-50 px-1.5 py-1 text-[10px]  bg-emerald-50 text-emerald-700"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-lucide="truck" aria-hidden="true" class="lucide lucide-truck w-3.5 h-3.5 text-blue-600 shrink-0 -scale-x-100"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"></path><path d="M15 18H9"></path><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"></path><circle cx="17" cy="18" r="2"></circle><circle cx="7" cy="18" r="2"></circle></svg>
        <b>${outward.length} / ${pieces(outward)} PC's</b></div>` : ''}${other}</button>`;
}).join('');
  container.innerHTML = `<div class="min-w-[900px]"><div class="grid grid-cols-7 border-l border-t">${headers.map(day => `<div class="border-b border-r bg-slate-50 px-2 py-3 text-xs font-bold uppercase text-slate-500">${day}</div>`).join('')}${cells}</div></div>`;
  container.querySelectorAll('[data-day]').forEach(button => button.addEventListener('click', () => actions.openDay(button.dataset.day)));
}
