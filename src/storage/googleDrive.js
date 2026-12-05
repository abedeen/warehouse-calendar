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

  constructor() {
    console.log("checking")
    this.restoreSession();
  }

  restoreSession() {
    try {
      const token = localStorage.getItem('gdrive_token') || '';
      const expiresAt = Number(
        localStorage.getItem('gdrive_expires_at') || 0
      );

      // Treat the token as expired 60 seconds early.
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
    if (
      !this.accessToken ||
      !this.tokenExpiresAt ||
      Date.now() >= this.tokenExpiresAt - 60_000
    ) {
      this.clearPersistedSession();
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
    } catch (error) {
      console.warn('Could not clear Google Drive session:', error);
    }
  }

  signOut() {
    if (this.accessToken && window.google?.accounts?.oauth2) {
      window.google.accounts.oauth2.revoke(this.accessToken, () => {});
    }

    this.fileIds.clear();
    this.dataFolderId = '';
    this.rootFolderId = '';
    this.clearPersistedSession();
  }

  async signIn(clientId) {
    if (!clientId) {
      throw new Error('Enter your Google OAuth Client ID first.');
    }

    if (!window.google?.accounts?.oauth2) {
      throw new Error(
        'Google Identity Services is still loading. Wait and try again.'
      );
    }

    return new Promise((resolve, reject) => {
      const tokenClient =
        window.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: OAUTH_SCOPE,

          callback: response => {
            if (response.error) {
              reject(
                new Error(
                  response.error_description ||
                    response.error ||
                    'Google authorization failed.'
                )
              );
              return;
            }

            if (!response.access_token) {
              reject(new Error('Google did not return an access token.'));
              return;
            }

            this.accessToken = response.access_token;
            this.tokenExpiresAt =
              Date.now() +
              Number(response.expires_in || 3600) * 1000;

            try {
              localStorage.setItem(
                'gdrive_token',
                this.accessToken
              );
              localStorage.setItem(
                'gdrive_expires_at',
                String(this.tokenExpiresAt)
              );
              resolve();
            } catch (error) {
              this.clearPersistedSession();
              reject(
                new Error(
                  `Could not persist the Google session: ${error.message}`
                )
              );
            }
          },

          error_callback: error => {
            reject(
              new Error(error?.message || 'Google sign-in popup failed.')
            );
          },
        });

      tokenClient.requestAccessToken({ prompt: '' });
    });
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
     async getFileIdFromPath(relativePath) {
    if (!this.dataFolderId) throw new Error('Please resolve your data folder first.');
    
    const segments = relativePath.split('/').filter(p => p && p.trim() !== '');
    const firstSegment = segments[0];

    // Determine the correct parent anchor for the first segment
    let currentParentId = this.dataFolderId;

    if (this.rootFolderId && this.rootFolderId !== this.dataFolderId) {
      // WMS-Activities and data are different. Check if the first segment 
      // lives under dataFolderId first.
      const query = `name = '${firstSegment.replaceAll("'", "\\'")}' and '${this.dataFolderId}' in parents and trashed = false`;
      const params = new URLSearchParams({ q: query, fields: 'files(id)', pageSize: '1', supportsAllDrives: 'true' });
      const response = await this.request(`${DRIVE_API}/files?${params}`);
      const data = await response.json();
      
      // If not found inside the 'data' folder, fall back to the 'WMS-Activities' root folder anchor
      if (!data.files || data.files.length === 0) {
        currentParentId = this.rootFolderId;
      }
    }

    // Now navigate sequentially down the verified tree pathway layout
    for (let i = 0; i < segments.length; i++) {
      const name = segments[i];
      const isLast = (i === segments.length - 1);
      const escapedName = name.replaceAll("'", "\\'");
      
      // If we already pivoted the root parent for step 0, we don't query for it again
      if (i === 0 && currentParentId !== this.dataFolderId) {
        // We know it exists under rootFolderId, so let's fetch its explicit ID now
        let query = `name = '${escapedName}' and '${this.rootFolderId}' in parents and trashed = false`;
        if (!isLast) query += ` and mimeType = 'application/vnd.google-apps.folder'`;
        
        const params = new URLSearchParams({ q: query, fields: 'files(id)', pageSize: '1', supportsAllDrives: 'true' });
        const response = await this.request(`${DRIVE_API}/files?${params}`);
        const data = await response.json();
        if (!data.files || data.files.length === 0) {
          throw new Error(`Could not find "${name}" along path: ${relativePath}`);
        }
        currentParentId = data.files[0].id;
        continue;
      }

      let query = `name = '${escapedName}' and '${currentParentId}' in parents and trashed = false`;
      if (!isLast) {
        query += ` and mimeType = 'application/vnd.google-apps.folder'`;
      }

      const params = new URLSearchParams({
        q: query,
        fields: 'files(id,name)',
        pageSize: '1',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true'
      });

      const response = await this.request(`${DRIVE_API}/files?${params}`);
      const data = await response.json();
      const files = data.files || [];

      if (files.length === 0) {
        throw new Error(`Could not find "${name}" along path: ${relativePath}`);
      }

      currentParentId = files[0].id;
    }

    return currentParentId;
  }

  /**
   * Fetches an image file using its relative path and converts it into a browser-safe 
   * object URL that can be directly passed to an <img> element's src attribute.
   * @param {string} relativePath - Path within the data folder (e.g., 'photos/dock_a1_inward.png')
   * @returns {Promise<string>} A blob Object URL (e.g., 'blob:http://localhost...')
   */
  async fetchImageObjectURL(relativePath) {
    // 1. Resolve path to its explicit ID
    const fileId = await this.getFileIdFromPath(relativePath);

    // 2. Query the media endpoint to stream the binary image payload
    const response = await this.request(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`
    );

    // 3. Receive data as a binary Blob instead of plaintext string/json
    const blob = await response.blob();
    
    // 4. Create an ephemeral local reference URL for rendering
    return URL.createObjectURL(blob);
  }

}
