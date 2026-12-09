import { GoogleDriveClient } from './googleDrive.js';

const CONFIG_KEY = 'wms_google_drive_settings_v1';
const ACTIVITY_KEY = 'wms_calendar_activities_v1';
const RELOAD_PERIOD_KEY = 'wms_drive_period_sync_reload';

function getVisiblePeriod() {
  const view = document.querySelector('[data-view].bg-blue-600')?.dataset.view;
  const label = document.querySelector('#date-label')?.textContent?.trim() || '';
  if (!view || !label) return null;

  let start;
  let end;
  if (view === 'week') {
    const dates = label.match(/\d{4}-\d{2}-\d{2}/g) || [];
    if (dates.length < 2) return null;
    [start, end] = dates;
  } else if (view === 'month') {
    const match = label.match(/^([A-Za-z]+)\s+(\d{4})$/);
    if (!match) return null;
    const month = new Date(`${match[1]} 1, ${match[2]}`).getMonth();
    if (Number.isNaN(month)) return null;
    const year = Number(match[2]);
    const monthText = String(month + 1).padStart(2, '0');
    start = `${year}-${monthText}-01`;
    end = `${year}-${monthText}-${String(new Date(year, month + 1, 0).getDate()).padStart(2, '0')}`;
  } else {
    const date = new Date(label);
    if (Number.isNaN(date.getTime())) return null;
    start = end = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  return { view, start, end, key: `${view}:${start}:${end}` };
}

function setSyncStatus(message, failed = false) {
  const dot = document.querySelector('#drive-dot');
  const label = document.querySelector('#drive-label');
  if (dot) dot.className = `h-2 w-2 rounded-full ${failed ? 'bg-red-400' : 'bg-amber-400'}`;
  if (label) {
    label.textContent = `Google Drive · ${message}`;
    label.title = message;
  }
}

function datePrefixes(start, end) {
  const prefixes = [];
  const current = new Date(`${start}T12:00:00`);
  const last = new Date(`${end}T12:00:00`);
  for (; current <= last; current.setDate(current.getDate() + 1)) {
    prefixes.push(`${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}-${String(current.getDate()).padStart(2, '0')}_`);
  }
  return prefixes;
}

export function createDrivePeriodSync(store, googleDrive) {
  let syncing = false;
  let lastPeriodKey = '';
  let debounceTimer;

  async function fetchPeriod(period) {
    const config = JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}');
    if (!config.folderId) throw new Error('Set the Google Drive folder before syncing.');

    const parentId = await googleDrive.resolveDataFolder(config.folderId);
    const prefixes = datePrefixes(period.start, period.end);
    const query = [
      `'${parentId.replaceAll("'", "\\'")}' in parents`,
      "name contains 'message-'",
      "name contains '.json'",
      `(${prefixes.map(prefix => `name contains '${prefix}'`).join(' or ')})`,
      'trashed=false',
    ].join(' and ');

    const files = [];
    let pageToken = '';
    do {
      const params = new URLSearchParams({
        q: query,
        fields: 'nextPageToken,files(id,name,mimeType)',
        pageSize: '1000',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const response = await googleDrive.request(`https://www.googleapis.com/drive/v3/files?${params}`);
      const page = await response.json();
      files.push(...(page.files || []));
      pageToken = page.nextPageToken || '';
    } while (pageToken);

    const matched = files.filter(file => prefixes.some(prefix => file.name.startsWith(prefix)));
    const entries = await Promise.all(matched.map(async file => {
      const response = await googleDrive.request(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`
      );
      const raw = await response.text();
      JSON.parse(raw);
      googleDrive.fileIds.set(file.name, file.id);
      return [file.name, raw];
    }));

    return entries;
  }

  async function syncVisiblePeriod(force = false) {
    if (syncing || document.visibilityState === 'hidden') return;
    if (!googleDrive.isSignedIn) return;

    const period = getVisiblePeriod();
    if (!period || (!force && period.key === lastPeriodKey)) return;

    syncing = true;
    lastPeriodKey = period.key;
    setSyncStatus(`Fetching ${period.view} from Drive…`);
    try {
      const entries = await fetchPeriod(period);
      const freshRecords = Object.fromEntries(entries);
      localStorage.setItem(ACTIVITY_KEY, JSON.stringify(freshRecords));
      store.replaceAll(entries);
      sessionStorage.setItem(RELOAD_PERIOD_KEY, period.key);
      setSyncStatus(`Connected · ${entries.length} activities loaded`);
      window.dispatchEvent(new CustomEvent('drive-period-loaded', {
        detail: { period, count: entries.length },
      }));
    } catch (error) {
      lastPeriodKey = '';
      setSyncStatus(error.message || 'Drive sync failed', true);
      console.warn('Google Drive period sync failed:', error);
    } finally {
      syncing = false;
    }
  }

  function schedule(force = false) {
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => syncVisiblePeriod(force), 100);
  }

  return { syncVisiblePeriod, schedule };
}
