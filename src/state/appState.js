import { getToday } from '../data/dates.js';
export const TODAY = getToday();

export const state = {
  currentDate: new Date(),
  view: 'month',
  selectedTypes: new Set(['Inward', 'Outward', 'Asset Out', 'Photos']),
  selectedActivityId: null,
};
