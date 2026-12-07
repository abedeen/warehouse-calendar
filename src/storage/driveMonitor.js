const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const ACTIVITY_KEY = 'wms_calendar_activities_v1';
const CONFIG_KEY = 'wms_google_drive_settings_v1';
const SNAPSHOT_KEY = 'wms_drive_monitor_snapshot_v1';
const TOKEN_KEY = 'gdrive_token';
const EXPIRY_KEY = 'gdrive_expires_at';
const POLL_INTERVAL_MS = 60_000;

let checking = false;
let dataFolderId = '';

function setConnectionStatus(message, state = 'connected') {
  const dot = document.querySelector('#drive-dot');
  const label = document.querySelector('#drive-label');
  if (dot) dot.className = `h-2 w-2 rounded-full ${state === 'connected' ? 'bg-emerald-400' : state === 'error' ? 'bg-red-400' : 'bg-amber-400'}`;
  if (label) {
    label.textContent = `Google Drive · ${message}`;
    label.title = message;
  }
}

function notify(message) {
  const el = document.querySelector('#toast');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('translate-y-20', 'opacity-0');
  setTimeout(() => el.classList.add('translate-y-20', 'opacity-0'), 3500);
}

function getSession() {
  const token = localStorage.getItem(TOKEN_KEY) || '';
  const expiresAt = Number(localStorage.getItem(EXPIRY_KEY) || 0);
  if (!token || !expiresAt || Date.now() >= expiresAt - 60_000) {
    throw new Error('Google sign-in expired. Sign in again to check Drive.');
  }
  return token;
}

async function driveRequest(token, url) {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 401) {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(EXPIRY_KEY);
    throw new Error('Google authorization expired or was revoked. Sign in again.');
  }
  if (!response.ok) {
    let detail = '';
    try { detail = (await response.json()).error?.message || ''; } catch {}
    throw new Error(detail || `Google Drive check failed (${response.status}).`);
  }
  return response;
}

async function resolveDataFolder(token, folderInput) {
  const match = String(folderInput || '').match(/(?:folders\/|[?&]id=)([a-zA-Z0-9_-]+)/);
  const rootId = match?.[1] || String(folderInput || '').trim();
  if (!rootId) throw new Error('Enter the Google Drive folder ID in Drive settings.');
  if (dataFolderId) return dataFolderId;

  const params = new URLSearchParams({ fields: 'id,name,mimeType', supportsAllDrives: 'true' });
  const folderResponse = await driveRequest(token, `${DRIVE_API}/files/${encodeURIComponent(rootId)}?${params}`);
  const folder = await folderResponse.json();
  if (folder.mimeType !== 'application/vnd.google-apps.folder') throw new Error('The configured Google Drive ID is not a folder.');
  if (String(folder.name).toLowerCase() === 'data') {
    dataFolderId = rootId;
    return dataFolderId;
  }

  const query = `'${rootId.replaceAll("'", "\\'")}' in parents and name='data' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const searchParams = new URLSearchParams({ q: query, fields: 'files(id,name)', pageSize: '100', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' });
  const searchResponse = await driveRequest(token, `${DRIVE_API}/files?${searchParams}`);
  const { files = [] } = await searchResponse.json();
  dataFolderId = files[0]?.id || rootId;
  return dataFolderId;
}

async function listDriveFiles(token, folderId) {
  const query = `'${folderId.replaceAll("'", "\\'")}' in parents and name contains 'message-' and name contains '.json' and trashed=false`;
  const files = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({
      q: query,
      fields: 'nextPageToken,files(id,name,modifiedTime)',
      pageSize: '1000',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const response = await driveRequest(token, `${DRIVE_API}/files?${params}`);
    const page = await response.json();
    files.push(...(page.files || []));
    pageToken = page.nextPageToken || '';
  } while (pageToken);
  return files;
}

function readSnapshot() {
  try { return JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || '{}'); } catch { return {}; }
}

function writeSnapshot(files) {
  const snapshot = Object.fromEntries(files.map(file => [file.id, { name: file.name, modifiedTime: file.modifiedTime }]));
  localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
}

async function fetchActivity(token, file) {
  const response = await driveRequest(token, `${DRIVE_API}/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`);
  const raw = await response.text();
  JSON.parse(raw);
  return [file.name, raw];
}

async function checkDrive() {
  if (checking || document.visibilityState === 'hidden') return;
  let token;
  try {
    token = getSession();
  } catch (error) {
    setConnectionStatus('Sign in required', 'error');
    return;
  }

  let changed = false;
  try {
    checking = true;
    const config = JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}');
    const folderId = await resolveDataFolder(token, config.folderId);
    const files = await listDriveFiles(token, folderId);
    const previous = readSnapshot();
    const changedFiles = files.filter(file => {
      const old = previous[file.id];
      return !old || old.name !== file.name || old.modifiedTime !== file.modifiedTime;
    });

    const toFetch = Object.keys(previous).length ? changedFiles : files;
    if (toFetch.length) {
      const downloaded = await Promise.all(toFetch.map(file => fetchActivity(token, file)));
      const records = JSON.parse(localStorage.getItem(ACTIVITY_KEY) || '{}');
      for (const [fileName, raw] of downloaded) {
        if (records[fileName] !== raw) {
          records[fileName] = raw;
          changed = true;
        }
      }
      if (changed) localStorage.setItem(ACTIVITY_KEY, JSON.stringify(records));
    }

    writeSnapshot(files);
    setConnectionStatus('Connected · checked just now', 'connected');
    if (changed) {
      notify('New or updated Google Drive activity found. Refreshing…');
      setTimeout(() => window.location.reload(), 700);
    }
  } catch (error) {
    const authError = /sign in again|authorization expired|revoked/i.test(error.message);
    setConnectionStatus(authError ? 'Sign in required' : 'Check failed', 'error');
    console.warn('Google Drive background check failed:', error);
  } finally {
    checking = false;
  }
}

checkDrive();
setInterval(checkDrive, POLL_INTERVAL_MS);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkDrive();
});
