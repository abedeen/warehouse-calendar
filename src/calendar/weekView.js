import { formatDateISO, getPeriodDateRange, getDurationHours } from '../data/dates.js';
export function renderWeekView(container, events, state, actions) {
  const { days } = getPeriodDateRange(state.currentDate, 'week');
  const names = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  container.innerHTML = `<div class="flex min-h-full min-w-[1100px]">${days.map((day, index) => {
    const iso = formatDateISO(day), daily = events.filter(event => event.date === iso);
    const inbound = daily.filter(event => event.type === 'Inward');
    const car = daily.filter(event => event.type === 'Photos');
    const person = daily.filter(event => event.type === 'Skip');
    const outbound = daily.filter(event => event.type === 'Outward');
    const pieces = inbound.reduce((sum, event) => sum + event.pallets, 0);
    console.log("ok")
    const car_count = car.reduce((sum, event) => sum + event.photos.length, 0);
    const person_count = person.reduce((sum, event) => sum + event.photos.length, 0);
    const cap = Math.min(100, Math.round(daily.reduce((sum, event) => sum + getDurationHours(event.startTime, event.endTime), 0) / 32 * 100));
    return `<section class="min-w-[155px] flex-1 border-r bg-white last:border-0"><header class="sticky top-0 border-b bg-slate-50 p-3"><div class="flex items-center justify-between"><span class="text-xs font-bold uppercase text-slate-500">${names[index]}</span><button data-day="${iso}" class="rounded-full px-2 py-1 text-sm font-bold hover:bg-blue-100">${day.getDate()}</button></div><div class="mt-2 text-[11px] text-slate-500">${daily.length} activities · ${cap}% capacity</div><div class="mt-1 h-1.5 rounded bg-slate-200"><div class="h-1.5 rounded bg-blue-600" style="width:${cap}%"></div></div></header><button data-day="${iso}" class="w-full p-3 text-left hover:bg-blue-50"><div class="text-xs text-slate-600">Car / Trucks <b class="float-right text-slate-900">${car_count} </b></div><div class="mt-2 text-xs text-slate-600">Persons <b class="float-right text-slate-900">${person_count}</b></div><div class="mt-2 text-xs text-slate-600 hidden">No invoice <b class="float-right text-amber-700">${daily.filter(event => event.invoice === false).length}</b></div></button></section>`;
  }).join('')}</div>`;
  container.querySelectorAll('[data-day]').forEach(button => button.addEventListener('click', () => actions.openDay(button.dataset.day)));
}
