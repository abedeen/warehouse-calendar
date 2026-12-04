const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const OAUTH_SCOPE = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly';

function normalizeFolderId(input) {
  const value = String(input || '').trim();
  if (!value) return '';
  const match = value.match(/(?:folders\/|[?&]id=)([a-zA-Z0-9_-]+)/);
  return match?.[1] || value;
}

/** Browser-only Google Drive adapter. */
export class GoogleDriveClient {
  accessToken = '';
  tokenExpiresAt = 0;
  fileIds = new Map();
  dataFolderId = '';
  rootFolderId = '';

  get isSignedIn() {
    return Boolean(this.accessToken && Date.now() < this.tokenExpiresAt);
  }

  async signIn(clientId) {
    if (!clientId) throw new Error('Enter your Google OAuth Client ID first.');
    if (!window.google?.accounts?.oauth2) {
      throw new Error('Google Identity Services is still loading. Wait a moment and retry.');
    }

    return new Promise((resolve, reject) => {
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: OAUTH_SCOPE,
        callback: response => {
          if (response.error) reject(new Error(response.error_description || response.error));
          else {
            this.accessToken = response.access_token;
            this.tokenExpiresAt = Date.now() + (Number(response.expires_in || 3600) * 1000);
            resolve();
          }
        },
        error_callback: error => reject(new Error(error?.message || 'Google sign-in popup failed.')),
      });
      tokenClient.requestAccessToken({ prompt: '' });
    });
  }

  signOut() {
    if (this.accessToken && window.google?.accounts?.oauth2) {
      window.google.accounts.oauth2.revoke(this.accessToken, () => {});
    }
    this.accessToken = '';
    this.tokenExpiresAt = 0;
    this.fileIds.clear();
    this.dataFolderId = '';
    this.rootFolderId = '';
  }

  async request(url, options = {}) {
    if (!this.isSignedIn) throw new Error('Your Google Drive session has expired. Sign in again.');
    const response = await fetch(url, {
      ...options,
      headers: { Authorization: `Bearer ${this.accessToken}`, ...options.headers },
    });
    if (response.status === 401) {
      this.accessToken = '';
      this.tokenExpiresAt = 0;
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
  }

  async accountNameHint() {
    return 'the signed-in Google account';
  }

  async resolveDataFolder(folderInput) {
    const rootFolderId = normalizeFolderId(folderInput);
    if (!rootFolderId) throw new Error('Enter the WMS-Activities/data folder ID.');

    if (this.dataFolderId === rootFolderId) return rootFolderId;

    // The folder entered may already be the data folder. Verify it before
    // searching for a child named data; this also avoids a misleading 404.
    const folderParams = new URLSearchParams({ fields: 'id,name,mimeType,driveId', supportsAllDrives: 'true' });
    const folderResponse = await this.request(`${DRIVE_API}/files/${encodeURIComponent(rootFolderId)}?${folderParams}`);
    const folder = await folderResponse.json();
    if (folder.mimeType !== 'application/vnd.google-apps.folder') {
      throw new Error(`The supplied ID belongs to “${folder.name || 'a non-folder item'}”, not a folder. Paste a folder URL or folder ID.`);
    }

    // If the supplied folder is named data, use it directly.
    if (String(folder.name).toLowerCase() === 'data') {
      this.rootFolderId = rootFolderId;
      this.dataFolderId = rootFolderId;
      return rootFolderId;
    }

    // Otherwise search for the data child of WMS-Activities.
    const query = `'${rootFolderId.replaceAll("'", "\\'")}' in parents and mimeType='application/vnd.google-apps.folder' and name='data' and trashed=false`;
    const params = new URLSearchParams({
      q: query,
      fields: 'files(id,name,driveId)',
      pageSize: '100',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    const search = await this.request(`${DRIVE_API}/files?${params}`);
    const { files = [] } = await search.json();

    this.rootFolderId = rootFolderId;
    this.dataFolderId = files[0]?.id || rootFolderId;
    return this.dataFolderId;
  }

  async listActivities(folderInput) {
    const parentId = await this.resolveDataFolder(folderInput);
    const clauses = ["name contains 'message-'", "name contains '.json'", 'trashed=false'];
    if (parentId) clauses.unshift(`'${parentId.replaceAll("'", "\\'")}' in parents`);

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
        JSON.parse(raw);
        nextMap.set(file.name, file.id);
        return [file.name, raw];
      } catch (error) {
        console.warn(`Skipping unreadable Drive file ${file.name}`, error);
        return null;
      }
    }));

    this.fileIds = nextMap;
    return activities.filter(Boolean);
  }

  async uploadActivity(folderInput, fileName, document) {
    const parentId = await this.resolveDataFolder(folderInput);
    const metadata = { name: fileName, mimeType: 'application/json', ...(parentId ? { parents: [parentId] } : {}) };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', new Blob([JSON.stringify(document, null, 2)], { type: 'application/json' }));
    const response = await this.request(`${UPLOAD_API}/files?uploadType=multipart&fields=id,name&supportsAllDrives=true`, {
      method: 'POST', body: form,
    });
    const created = await response.json();
    this.fileIds.set(fileName, created.id);
    return created;
  }

  async deleteActivity(fileName) {
    const fileId = this.fileIds.get(fileName);
    if (!fileId) throw new Error(`No Google Drive file ID is indexed for ${fileName}. Re-sync and retry.`);
    await this.request(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, { method: 'DELETE' });
    this.fileIds.delete(fileName);
  }
}
