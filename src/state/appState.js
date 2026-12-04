export const TODAY = '2026-10-20';

export const state = {
  currentDate: new Date(2026, 9, 1),
  view: 'month',
  selectedTypes: new Set(['Inward', 'Outward', 'Asset Out', 'Photos']),
  selectedActivityId: null,
};
