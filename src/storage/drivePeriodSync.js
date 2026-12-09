import { GoogleDriveClient } from './googleDrive.js';

const CONFIG_KEY = 'wms_google_drive_settings_v1';
const ACTIVITY_KEY = 'wms_calendar_activities_v1';
const RELOAD_PERIOD_KEY = 'wms_drive_period_sync_reload';
const PERIOD_SELECTOR = '#prev, #next, #today, [data-view], [data-day], .lucide-chevron-left';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';

const drive = new GoogleDriveClient();
let syncing = false;
let debounceTimer;
let lastPeriodKey = '';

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

function showSyncToast(message, failed = false) {
  const toast = document.querySelector('#toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove('translate-y-20', 'opacity-0');
  window.clearTimeout(showSyncToast.timer);
  showSyncToast.timer = window.setTimeout(() => toast.classList.add('translate-y-20', 'opacity-0'), failed ? 5000 : 3000);
}

function datePrefixes(start, end) {
  const prefixes = [];
  const current = new Date(`${start}T12:00:00`);
  const last = new Date(`${end}T12:00:00`);
  for (; current <= last; current.setDate(current.getDate() + 1)) {
    const iso = `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}-${String(current.getDate()).padStart(2, '0')}`;
    prefixes.push(`${iso}_`);
  }
  return prefixes;
}

let periodFetchSeq = 0;

async function fetchPeriodActivities(folderId, period) {
  const fetchId = ++periodFetchSeq;
  const parentId = await drive.resolveDataFolder(folderId);
  const expectedPrefixes = datePrefixes(period.start, period.end);
  const prefixClauses = expectedPrefixes.map(prefix => `name contains '${prefix}'`);
  const query = [
    `'${parentId.replaceAll("'", "\\'")}' in parents`,
    "name contains 'message-'",
    "name contains '.json'",
    `(${prefixClauses.join(' or ')})`,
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
    console.info(`[#${fetchId}] Drive query (${period.key}):`, { parentId, query });
    const response = await drive.request(`${DRIVE_API}/files?${params}`);
    const page = await response.json();
    files.push(...(page.files || []));
    pageToken = page.nextPageToken || '';
  } while (pageToken);

  const matchedFiles = files.filter(file =>
    expectedPrefixes.some(prefix => file.name.startsWith(prefix))
  );

  console.info(
    `[#${fetchId}] Drive files (${period.key}): total=${files.length}, matched=${matchedFiles.length}`,
    matchedFiles.map(f => f.name)
  );

  const results = await Promise.all(matchedFiles.map(async file => {
    try {
      const response = await drive.request(
        `${DRIVE_API}/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`
      );
      const raw = await response.text();
      JSON.parse(raw);
      drive.fileIds.set(file.name, file.id);
      return [file.name, raw];
    } catch (error) {
      console.warn(`[#${fetchId}] Skipping unreadable Drive file ${file.name}`, error);
      return null;
    }
  }));

  const valid = results.filter(Boolean);
  console.info(
    `[#${fetchId}] Fetched ${valid.length} valid activities for ${period.key}:`,
    valid.map(([name]) => name)
  );
  return valid;
}
async function syncVisiblePeriod(force = false) {
  console.log('syncVisiblePeriod called. Force:', force, 'Syncing:', syncing, 'Last Period Key:', lastPeriodKey);
  if (syncing || document.visibilityState === 'hidden' || !drive.isSignedIn)
    {
      setSyncStatus('Drive sync failed', true);
      return;
    }
  const period = getVisiblePeriod();
  // if (!period || (!force && period.key === lastPeriodKey)) return;

  const config = (() => {
    try { return JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}'); } catch { return {}; }
  })();
   if (!config.folderId) return;

  lastPeriodKey = period.key;
  syncing = true;
  setSyncStatus(`Fetching ${period.view} from Drive…`);
  try {
    // Always query Drive for this exact visible period. Do not use the locally cached activities as the source.
    const entries = await fetchPeriodActivities(config.folderId, period);
    const freshRecords = Object.fromEntries(entries);
    localStorage.setItem(ACTIVITY_KEY, JSON.stringify(freshRecords));

    // The app initializes its in-memory store from localStorage, so reload once after replacing it.
    // The session marker prevents the startup sync from causing a reload loop.
    sessionStorage.setItem(RELOAD_PERIOD_KEY, period.key);
    showSyncToast(`Fetched ${entries.length} activities for ${period.start} – ${period.end}. Refreshing…`);
    //window.location.reload();
  } catch (error) {
    lastPeriodKey = '';
    setSyncStatus(error.message || 'Drive sync failed', true);
    showSyncToast(error.message || 'Could not fetch this period from Google Drive.', true);
    console.warn('Google Drive period sync failed:', error);
  } finally {
    syncing = false;
  }
}

document.addEventListener('click', event => {
  console.log('Document click event:', event.target);
  if (!event.target.closest(PERIOD_SELECTOR)) return;
  window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(() => syncVisiblePeriod(), 0);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    lastPeriodKey = '';
    syncVisiblePeriod(true);
  }
});

// On reload after a successful fetch, skip one startup request. A later page refresh still fetches fresh data.
// window.setTimeout(() => {
//   const period = getVisiblePeriod();
//   const reloadPeriod = sessionStorage.getItem(RELOAD_PERIOD_KEY);
//   if (reloadPeriod && period?.key === reloadPeriod) {
//     sessionStorage.removeItem(RELOAD_PERIOD_KEY);
//     lastPeriodKey = period.key;
//     return;
//   }
//   syncVisiblePeriod(true);
// }, 0);
