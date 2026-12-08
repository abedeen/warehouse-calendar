import { GoogleDriveClient } from './googleDrive.js';

const CONFIG_KEY = 'wms_google_drive_settings_v1';
const ACTIVITY_KEY = 'wms_calendar_activities_v1';
const PERIOD_SELECTOR = '#prev, #next, #today, [data-view], [data-day]';

const drive = new GoogleDriveClient();
let syncing = false;
let debounceTimer;
let lastPeriodKey = '';

function getPeriodKey() {
  const view = document.querySelector('[data-view].bg-blue-600')?.dataset.view || '';
  const label = document.querySelector('#date-label')?.textContent?.trim() || '';
  return view && label ? `${view}:${label}` : '';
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

async function syncVisiblePeriod(force = false) {
  if (syncing || document.visibilityState === 'hidden' || !drive.isSignedIn) return;
  const periodKey = getPeriodKey();
  if (!periodKey || (!force && periodKey === lastPeriodKey)) return;

  const config = (() => {
    try { return JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}'); } catch { return {}; }
  })();
  if (!config.folderId) return;

  lastPeriodKey = periodKey;
  syncing = true;
  setSyncStatus('Refreshing Drive activities…');
  try {
    // Fetch current Drive contents on startup and whenever the visible period changes.
    const entries = await drive.listActivities(config.folderId);
    const freshRecords = Object.fromEntries(entries);
    const cachedRecords = (() => {
      try { return JSON.parse(localStorage.getItem(ACTIVITY_KEY) || '{}'); } catch { return {}; }
    })();
    const same = Object.keys(cachedRecords).length === Object.keys(freshRecords).length
      && Object.entries(freshRecords).every(([fileName, raw]) => cachedRecords[fileName] === raw);

    if (!same) {
      localStorage.setItem(ACTIVITY_KEY, JSON.stringify(freshRecords));
      showSyncToast(`Loaded ${entries.length} fresh activities from Google Drive. Refreshing…`);
      window.location.reload();
    } else {
      setSyncStatus('Connected · Drive data is up to date');
    }
  } catch (error) {
    lastPeriodKey = '';
    setSyncStatus(error.message || 'Drive sync failed', true);
    showSyncToast(error.message || 'Could not refresh data from Google Drive.', true);
    console.warn('Google Drive refresh failed:', error);
  } finally {
    syncing = false;
  }
}

document.addEventListener('click', event => {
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

// Initial render in main.js creates the date label and active view before this runs.
window.setTimeout(() => syncVisiblePeriod(true), 0);
