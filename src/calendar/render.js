import { renderDayView } from './dayView.js';
import { renderWeekView } from './weekView.js';
import { renderMonthView } from './monthView.js';
export function renderCalendar(container, activities, state, actions) {
  if (state.view === 'day') renderDayView(container, activities, state, actions);
  else if (state.view === 'week') renderWeekView(container, activities, state, actions);
  else renderMonthView(container, activities, state, actions);
}
