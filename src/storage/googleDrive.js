const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const OAUTH_SCOPE = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly';

/** Browser-only Google Drive adapter. Tokens stay in memory and are never persisted. */
export class GoogleDriveClient {
  accessToken = '';
  tokenExpiresAt = 0;
  fileIds = new Map();
  dataFolderId = '';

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
          if (response.error) {
            reject(new Error(response.error_description || response.error));
            return;
          }
          this.accessToken = response.access_token;
          this.tokenExpiresAt = Date.now() + (Number(response.expires_in || 3600) * 1000);
          resolve();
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
      throw new Error(detail || `Google Drive request failed (${response.status}).`);
    }
    return response;
  }

  async resolveDataFolder(rootFolderId) {
    if (!rootFolderId) return '';
    if (this.dataFolderId && this.rootFolderId === rootFolderId) return this.dataFolderId;
    const query = `'${rootFolderId.replaceAll("'", "\\'")}' in parents and mimeType='application/vnd.google-apps.folder' and name='data' and trashed=false`;
    const url = `${DRIVE_API}/files?q=${encodeURIComponent(query)}&fields=files(id,name)&pageSize=100`;
    const response = await this.request(url);
    const { files = [] } = await response.json();
    this.rootFolderId = rootFolderId;
    this.dataFolderId = files[0]?.id || rootFolderId;
    return this.dataFolderId;
  }

  async listActivities(rootFolderId) {
    const parentId = await this.resolveDataFolder(rootFolderId);
    const clauses = ["name contains 'message-'", "name contains '.json'", 'trashed=false'];
    if (parentId) clauses.unshift(`'${parentId.replaceAll("'", "\\'")}' in parents`);

    const allFiles = [];
    let pageToken = '';
    do {
      const params = new URLSearchParams({
        q: clauses.join(' and '),
        fields: 'nextPageToken,files(id,name,mimeType,webViewLink)',
        pageSize: '1000',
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
        const response = await this.request(`${DRIVE_API}/files/${encodeURIComponent(file.id)}?alt=media`);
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

  async uploadActivity(rootFolderId, fileName, document) {
    const parentId = await this.resolveDataFolder(rootFolderId);
    const metadata = { name: fileName, mimeType: 'application/json', ...(parentId ? { parents: [parentId] } : {}) };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', new Blob([JSON.stringify(document, null, 2)], { type: 'application/json' }));
    const response = await this.request(`${UPLOAD_API}/files?uploadType=multipart&fields=id,name`, {
      method: 'POST', body: form,
    });
    const created = await response.json();
    this.fileIds.set(fileName, created.id);
    return created;
  }

  async deleteActivity(fileName) {
    const fileId = this.fileIds.get(fileName);
    if (!fileId) throw new Error(`No Google Drive file ID is indexed for ${fileName}. Re-sync and retry.`);
    await this.request(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
    this.fileIds.delete(fileName);
  }
}
