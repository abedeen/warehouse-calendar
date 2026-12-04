import { normalizeActivity } from '../data/normalize.js';
import { SEED_ACTIVITIES } from '../data/seedActivities.js';

export function createFileStore(storage = globalThis.localStorage) {
  const key = 'wms_calendar_activities_v1';
  let records = new Map();
  function persist() {
    try { storage?.setItem(key, JSON.stringify(Object.fromEntries(records))); } catch (error) { console.warn('Could not persist sandbox data', error); }
  }
  function initialize(seed = SEED_ACTIVITIES) {
    try {
      const saved = JSON.parse(storage?.getItem(key) || 'null');
      if (saved && typeof saved === 'object' && Object.keys(saved).length) {
        records = new Map(Object.entries(saved));
        return;
      }
    } catch (error) { console.warn('Ignoring invalid saved sandbox data', error); }
    records = new Map(seed.map((item, index) => {
      const id = item.id || `seed-${index}`;
      const fileName = `message-${String(id).replace(/^msg_/, '')}.json`;
      return [fileName, JSON.stringify(item, null, 2)];
    }));
    persist();
  }
  function listActivities() {
    return [...records].flatMap(([fileName, json]) => {
      try { return [normalizeActivity(JSON.parse(json), fileName)]; } catch { return []; }
    }).sort((a, b) => a.fileName.localeCompare(b.fileName));
  }
  function readFile(fileName) { return records.get(fileName) || null; }
  function writeActivity(activity) {
    const numericId = activity.id || String(Date.now());
    let fileName = `message-${String(numericId).replace(/^msg_/, '')}.json`;
    let suffix = 1;
    while (records.has(fileName)) fileName = `message-${String(numericId).replace(/^msg_/, '')}_${suffix++}.json`;
    const raw = { ...activity, id: `msg_${fileName.replace(/^message-/, '').replace(/\.json$/, '')}` };
    records.set(fileName, JSON.stringify(raw, null, 2));
    persist();
    return normalizeActivity(raw, fileName);
  }
  function replaceAll(entries) {
    records = new Map(entries);
    persist();
    return records.size;
  }
  function deleteActivity(fileName) {
    const deleted = records.delete(fileName);
    if (deleted) persist();
    return deleted;
  }
  return { initialize, listActivities, readFile, writeActivity, replaceAll, deleteActivity };
}
