const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const OAUTH_SCOPE = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly';
let activeDriveRequests = 0;
let driveProgressIndicator;

function showDriveProgress() {
  activeDriveRequests += 1;
  if (!driveProgressIndicator) {
    driveProgressIndicator = document.createElement('div');
    driveProgressIndicator.id = 'google-drive-progress';
    driveProgressIndicator.className = 'fixed bottom-5 left-1/2 z-[120] flex -translate-x-1/2 items-center gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-xl';
    driveProgressIndicator.setAttribute('role', 'status');
    driveProgressIndicator.setAttribute('aria-live', 'polite');
    driveProgressIndicator.innerHTML = `
      <svg class="h-5 w-5 animate-spin text-sky-400" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
        <path class="opacity-90" fill="currentColor" d="M4 12a8 8 0 0 1 8-8V0C5.373 0 0 5.373 0 12h4z" transform="translate(0 0)"></path>
      </svg>
      <span>Loading data from Google Drive…</span>`;
  }
  if (!driveProgressIndicator.isConnected) document.body.appendChild(driveProgressIndicator);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeDriveRequests = Math.max(0, activeDriveRequests - 1);
    if (activeDriveRequests === 0) driveProgressIndicator?.remove();
  };
}

function normalizeFolderId(input) {
  const value = String(input || '').trim();
  if (!value) return '';
  const match = value.match(/(?:folders\/|[?&]id=)([a-zA-Z0-9_-]+)/);
  return match?.[1] || value;
}

function escapeDriveQuery(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll("'", "\\'");
}

function getVisibleDatePrefixes() {
  const label = document.querySelector('#date-label')?.textContent?.trim() || '';
  const activeView = document.querySelector('[data-view].bg-blue-600')?.dataset.view;
  if (!activeView || !label) {
    throw new Error('Select a calendar day, week, or month before syncing Google Drive.');
  }

  if (activeView === 'week') {
    const dates = label.match(/\d{4}-\d{2}-\d{2}/g) || [];
    if (dates.length < 2) throw new Error('Could not determine the visible week.');
    const start = new Date(`${dates[0]}T12:00:00`);
    const end = new Date(`${dates[1]}T12:00:00`);
    const prefixes = [];
    for (const date = new Date(start); date <= end; date.setDate(date.getDate() + 1)) {
      prefixes.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}_`);
    }
    return { view: activeView, prefixes };
  }

  if (activeView === 'day') {
    const date = new Date(label);
    if (Number.isNaN(date.getTime())) throw new Error('Could not determine the visible day.');
    return {
      view: activeView,
      prefixes: [`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}_`],
    };
  }

  const monthMatch = label.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (activeView === 'month' && monthMatch) {
    const monthIndex = new Date(`${monthMatch[1]} 1, ${monthMatch[2]}`).getMonth();
    if (Number.isNaN(monthIndex)) throw new Error('Could not determine the visible month.');
    return {
      view: activeView,
      prefixes: [`${monthMatch[2]}-${String(monthIndex + 1).padStart(2, '0')}-`],
    };
  }

  throw new Error('Could not determine the visible calendar period.');
}

/** Browser-only Google Drive adapter. */
export class GoogleDriveClient {
  accessToken = '';
  tokenExpiresAt = 0;
  fileIds = new Map();
  pathIds = new Map();
  dataFolderId = '';
  rootFolderId = '';

  constructor() {
    this.restoreSession();
  }

  restoreSession() {
    try {
      const token = localStorage.getItem('gdrive_token') || '';
      const expiresAt = Number(localStorage.getItem('gdrive_expires_at') || 0);
      if (!token || !expiresAt || Date.now() >= expiresAt - 60_000) {
        this.clearPersistedSession();
        return false;
      }
      this.accessToken = token;
      this.tokenExpiresAt = expiresAt;
      return true;
    } catch (error) {
      console.warn('Could not restore Google Drive session:', error);
      return false;
    }
  }

  get isSignedIn() {
    const EXPIRY_BUFFER_MS = 60_000;
    this.accessToken = localStorage.getItem('gdrive_token') || '';
    this.tokenExpiresAt = Number(localStorage.getItem('gdrive_expires_at') || 0);
    if (!this.accessToken || !this.tokenExpiresAt || Date.now() >= this.tokenExpiresAt - EXPIRY_BUFFER_MS) {
      return false;
    }
    return true;
  }

  clearPersistedSession() {
    this.accessToken = '';
    this.tokenExpiresAt = 0;
    try {
      localStorage.removeItem('gdrive_token');
      localStorage.removeItem('gdrive_expires_at');
      localStorage.removeItem('wms_calendar_activities_v1');
    } catch (error) {
      console.warn('Could not clear Google Drive session:', error);
    }
  }

  signOut() {
    if (this.accessToken && window.google?.accounts?.oauth2) {
      window.google.accounts.oauth2.revoke(this.accessToken, () => {});
    }
    this.fileIds.clear();
    this.pathIds.clear();
    this.dataFolderId = '';
    this.rootFolderId = '';
    this.clearPersistedSession();
  }

  async signIn(clientId) {
    if (!clientId) throw new Error('Enter your Google OAuth Client ID first.');
    if (!window.google?.accounts?.oauth2) throw new Error('Google Identity Services is still loading. Wait and try again.');
    return new Promise((resolve, reject) => {
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: OAUTH_SCOPE,
        callback: response => {
          // console.log('Google sign-in response:', response);
          if (response.error) {
            reject(new Error(response.error_description || response.error || 'Google authorization failed.'));
            return;
          }
          if (!response.access_token) {
            reject(new Error('Google did not return an access token.'));
            return;
          }
          this.accessToken = response.access_token;
          this.tokenExpiresAt = Date.now() + Number(response.expires_in || 3600) * 1000;
          try {
            localStorage.setItem('gdrive_token', this.accessToken);
            localStorage.setItem('gdrive_expires_at', String(this.tokenExpiresAt));
            resolve();
          } catch (error) {
            this.clearPersistedSession();
            reject(new Error(`Could not persist the Google session: ${error.message}`));
          }
        },
        error_callback: error => reject(new Error(error?.message || 'Google sign-in popup failed.')),
      });
      tokenClient.requestAccessToken({ prompt: '' });
    });
  }

  async request(url, options = {}) {
    if (!this.isSignedIn) throw new Error('Your Google Drive session has expired. Sign in again.');
    const releaseProgress = showDriveProgress();
    try {
      const response = await fetch(url, {
        ...options,
        headers: { Authorization: `Bearer ${this.accessToken}`, ...options.headers },
      });
      if (response.status === 401) {
        this.clearPersistedSession();
        throw new Error('Google Drive session expired. Sign in again.');
      }
      if (!response.ok) {
        let detail = '';
        try { detail = (await response.json()).error?.message || ''; } catch {}
        if (response.status === 404) {
          throw new Error(`Google Drive file or folder not found. Verify the Folder ID and share it with ${await this.accountNameHint()}.`);
        }
        throw new Error(detail || `Google Drive request failed (${response.status}).`);
      }
      return response;
    } finally {
      releaseProgress();
    }
  }

  async accountNameHint() {
    return 'the signed-in Google account';
  }

  async resolveDataFolder(folderInput) {
    const folderId = normalizeFolderId(folderInput);
    if (!folderId) throw new Error('Enter the WMS-Activities/data folder ID.');
    if (this.dataFolderId === folderId) return folderId;

    const folderParams = new URLSearchParams({
      fields: 'id,name,mimeType,driveId,parents',
      supportsAllDrives: 'true',
    });
    const folderResponse = await this.request(`${DRIVE_API}/files/${encodeURIComponent(folderId)}?${folderParams}`);
    const folder = await folderResponse.json();
    if (folder.mimeType !== 'application/vnd.google-apps.folder') {
      throw new Error(`The supplied ID belongs to “${folder.name || 'a non-folder item'}”, not a folder. Paste a folder URL or folder ID.`);
    }

    this.pathIds.clear();

    if (String(folder.name).toLowerCase() === 'data') {
      this.rootFolderId = folder.parents?.[0] || folderId;
      this.dataFolderId = folderId;
      return folderId;
    }

    const query = `'${escapeDriveQuery(folderId)}' in parents and mimeType='application/vnd.google-apps.folder' and name='data' and trashed=false`;
    const params = new URLSearchParams({
      q: query,
      fields: 'files(id,name,driveId)',
      pageSize: '100',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    const search = await this.request(`${DRIVE_API}/files?${params}`);
    const { files = [] } = await search.json();
    this.rootFolderId = folderId;
    this.dataFolderId = files[0]?.id || folderId;
    return this.dataFolderId;
  }

  async listActivities(folderInput) {
    const parentId = await this.resolveDataFolder(folderInput);
    const { view, prefixes } = getVisibleDatePrefixes();
    const nameClauses = prefixes.map(prefix => `name contains '${escapeDriveQuery(prefix)}'`);
    const clauses = [
      `'${escapeDriveQuery(parentId)}' in parents`,
      "name contains 'message-'",
      "name contains '.json'",
      `(${nameClauses.join(' or ')})`,
      'trashed=false',
    ];

    const allFiles = [];
    let pageToken = '';
    do {
      const params = new URLSearchParams({
        q: clauses.join(' and '),
        fields: 'nextPageToken,files(id,name,mimeType,webViewLink)',
        pageSize: '1000',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const response = await this.request(`${DRIVE_API}/files?${params}`);
      const page = await response.json();
      allFiles.push(...(page.files || []));
      pageToken = page.nextPageToken || '';
    } while (pageToken);

    const nextMap = new Map();
    const activities = await Promise.all(allFiles.map(async file => {
      try {
        const response = await this.request(`${DRIVE_API}/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`);
        const raw = await response.text();
        const activity = JSON.parse(raw);
        const date = String(activity.date || activity.timestamp || '').slice(0, 10);
        const { start, end } = visibleDateRange();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < start || date > end) return null;
        nextMap.set(file.name, file.id);
        return [file.name, raw];
      } catch (error) {
        console.warn(`Skipping unreadable or out-of-period Drive file ${file.name}`, error);
        return null;
      }
    }));

    this.fileIds = nextMap;
    this.lastSyncedView = view;
    return activities.filter(Boolean);
  }

  async fetchActivity(fileName, folderInput) {
    const parentId = await this.resolveDataFolder(folderInput);
    let fileId = this.fileIds.get(fileName);

    if (!fileId) {
      const query = `'${escapeDriveQuery(parentId)}' in parents and name='${escapeDriveQuery(fileName)}' and trashed=false`;
      const params = new URLSearchParams({
        q: query,
        fields: 'files(id,name)',
        pageSize: '1',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
      });
      const response = await this.request(`${DRIVE_API}/files?${params}`);
      const { files = [] } = await response.json();
      fileId = files[0]?.id;
      if (!fileId) return null;
      this.fileIds.set(fileName, fileId);
    }

    const response = await this.request(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`);
    return response.text();
  }

  async uploadActivity(folderInput, fileName, document) {
    const parentId = await this.resolveDataFolder(folderInput);
    const date = String(document.date || '').slice(0, 10);
    const safeFileName = /^\d{4}-\d{2}-\d{2}_/.test(fileName) ? fileName : `${date}_${fileName}`;
    if (!/^\d{4}-\d{2}-\d{2}_/.test(safeFileName)) {
      throw new Error('Activity must have a valid YYYY-MM-DD date before it can be uploaded.');
    }
    const metadata = { name: safeFileName, mimeType: 'application/json', ...(parentId ? { parents: [parentId] } : {}) };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', new Blob([JSON.stringify(document, null, 2)], { type: 'application/json' }));
    const response = await this.request(`${UPLOAD_API}/files?uploadType=multipart&fields=id,name&supportsAllDrives=true`, {
      method: 'POST',
      body: form,
    });
    const created = await response.json();
    this.fileIds.set(fileName, created.id);
    this.fileIds.set(created.name, created.id);
    return created;
  }

  async deleteActivity(fileName) {
    const fileId = this.fileIds.get(fileName);
    if (!fileId) throw new Error(`No Google Drive file ID is indexed for ${fileName}. Re-sync and retry.`);
    await this.request(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, { method: 'DELETE' });
    this.fileIds.delete(fileName);
  }

  

  async fetchImageObjectURL(relativePath) {
    const fileId = await this.getFileIdFromPath(relativePath);
    const response = await this.request(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`);
  //  console.log('Fetched image from Google Drive:', relativePath, '->', fileId, response);
    return URL.createObjectURL(await response.blob());
  }
    async findChildrenByName(parentId, name, expectFolder) {
    let query = `name = '${escapeDriveQuery(name)}' and '${escapeDriveQuery(parentId)}' in parents and trashed = false`;
    if (expectFolder) query += " and mimeType = 'application/vnd.google-apps.folder'";
    const params = new URLSearchParams({
      q: query,
      fields: 'files(id,name,mimeType,shortcutDetails(targetId))',
      pageSize: '20',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    const response = await this.request(`${DRIVE_API}/files?${params}`);
    const { files = [] } = await response.json();
    return files;
  }

  async findFileFallback(parentId, fileName) {
    const stem = fileName.replace(/\.[^.]+$/, '');
    const suffix = stem.split('_').pop() || stem;
    const query = `'${escapeDriveQuery(parentId)}' in parents and name contains '${escapeDriveQuery(suffix)}' and trashed = false`;
    const params = new URLSearchParams({
      q: query,
      fields: 'files(id,name,mimeType,shortcutDetails(targetId))',
      pageSize: '20',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    const response = await this.request(`${DRIVE_API}/files?${params}`);
    const { files = [] } = await response.json();
    return files[0] || null;
  }

  async getFileIdFromPath(relativePath) {
    const segments = String(relativePath || '')
      .split('/')
      .map(segment => segment.trim())
      .filter(Boolean);
    if (segments.length === 0) throw new Error(`Invalid empty path: ${relativePath}`);

    const normalizedKey = segments.join('/');
    const cached = this.pathIds.get(normalizedKey);
    if (cached) return cached;

    if (!this.dataFolderId) {
      const savedFolder = normalizeFolderId(localStorage.getItem('drive-folder-id') || '');
      if (savedFolder) await this.resolveDataFolder(savedFolder);
    }
    if (!this.dataFolderId) {
      throw new Error('Google Drive folder ID is not configured.');
    }

    let currentNodes = [...new Set([this.dataFolderId, this.rootFolderId].filter(Boolean))].map(id => ({ id }));

    for (let i = 0; i < segments.length; i++) {
      const name = segments[i];
      const isLast = i === segments.length - 1;
      const nextNodes = [];

      for (const node of currentNodes) {
        const matches = await this.findChildrenByName(node.id, name, !isLast);
        nextNodes.push(...matches);

        if (isLast && matches.length === 0) {
          const fallback = await this.findFileFallback(node.id, name);
          if (fallback) nextNodes.push(fallback);
        }
      }

      if (nextNodes.length === 0) {
        console.warn(`No match for "${name}" inside parent IDs:`, currentNodes.map(n => n.id));
        throw new Error(`Could not find "${name}" along path: ${relativePath}`);
      }
      currentNodes = nextNodes;
    }

    const match = currentNodes[0];
    const resolvedId =
      match.mimeType === 'application/vnd.google-apps.shortcut'
        ? match.shortcutDetails?.targetId || match.id
        : match.id;

    this.pathIds.set(normalizedKey, resolvedId);
    return resolvedId;
  }

}


function visibleDateRange() {
  const label = document.querySelector('#date-label')?.textContent?.trim() || '';
  const activeView = document.querySelector('[data-view].bg-blue-600')?.dataset.view;
  if (activeView === 'week') {
    const dates = label.match(/\d{4}-\d{2}-\d{2}/g) || [];
    if (dates.length >= 2) return { start: dates[0], end: dates[1] };
  }
  if (activeView === 'day') {
    const date = new Date(label);
    if (!Number.isNaN(date.getTime())) {
      const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      return { start: iso, end: iso };
    }
  }
  if (activeView === 'month') {
    const match = label.match(/^([A-Za-z]+)\s+(\d{4})$/);
    if (match) {
      const month = new Date(`${match[1]} 1, ${match[2]}`).getMonth();
      const year = Number(match[2]);
      const start = `${year}-${String(month + 1).padStart(2, '0')}-01`;
      const lastDay = new Date(year, month + 1, 0).getDate();
      const end = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      return { start, end };
    }
  }
  throw new Error('Could not determine the visible calendar date range.');
}
