const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const ACTIVITY_STORE_KEY = 'wms_calendar_activities_v1';
const DRIVE_CONFIG_KEY = 'wms_google_drive_settings_v1';
const TOKEN_KEY = 'gdrive_token';
const TOKEN_EXPIRY_KEY = 'gdrive_expires_at';

const $ = selector => document.querySelector(selector);
const modal = $('#json-modal');
const editor = $('#json-editor');
const errorElement = $('#json-error');
const statusElement = $('#json-save-status');
const saveButton = $('#json-save');
let selectedFileName = '';

function showError(message) {
  errorElement.textContent = message;
  errorElement.classList.remove('hidden');
}

function closeEditor() {
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
  selectedFileName = '';
}

function openEditor(fileName) {
  const records = JSON.parse(localStorage.getItem(ACTIVITY_STORE_KEY) || '{}');
  const raw = records[fileName];
  if (typeof raw !== 'string') throw new Error(`Could not find ${fileName} in the local activity store.`);

  selectedFileName = fileName;
  $('#json-file-name').textContent = fileName;
  editor.value = JSON.stringify(JSON.parse(raw), null, 2);
  errorElement.textContent = '';
  errorElement.classList.add('hidden');
  statusElement.textContent = 'Changes are saved to Google Drive and this browser.';
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  editor.focus();
}

function getDriveSession() {
  const token = localStorage.getItem(TOKEN_KEY) || '';
  const expiresAt = Number(localStorage.getItem(TOKEN_EXPIRY_KEY) || 0);
  if (!token || !expiresAt || Date.now() >= expiresAt - 60_000) {
    throw new Error('Google Drive session expired. Sign in again before saving.');
  }
  return token;
}

async function driveRequest(token, url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...options.headers },
  });
  if (!response.ok) {
    let detail = '';
    try { detail = (await response.json()).error?.message || ''; } catch {}
    throw new Error(detail || `Google Drive request failed (${response.status}).`);
  }
  return response;
}

async function resolveActivityFolder(token, configuredFolderId) {
  const match = configuredFolderId.match(/(?:folders\/|[?&]id=)([a-zA-Z0-9_-]+)/);
  const parentId = match?.[1] || configuredFolderId.trim();
  if (!parentId) throw new Error('Set the WMS-Activities folder in Google Drive settings first.');

  const params = new URLSearchParams({ fields: 'id,name,mimeType', supportsAllDrives: 'true' });
  const folderResponse = await driveRequest(token, `${DRIVE_API}/files/${encodeURIComponent(parentId)}?${params}`);
  const folder = await folderResponse.json();
  if (folder.mimeType !== 'application/vnd.google-apps.folder') {
    throw new Error('The configured Google Drive ID is not a folder.');
  }
  if (String(folder.name).toLowerCase() === 'data') return parentId;

  const query = `'${parentId.replaceAll("'", "\\'")}' in parents and name='data' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const searchParams = new URLSearchParams({
    q: query,
    fields: 'files(id,name)',
    pageSize: '100',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const searchResponse = await driveRequest(token, `${DRIVE_API}/files?${searchParams}`);
  const { files = [] } = await searchResponse.json();
  return files[0]?.id || parentId;
}

async function updateDriveFile(token, folderId, fileName, raw) {
  const query = `'${folderId.replaceAll("'", "\\'")}' in parents and name='${fileName.replaceAll("'", "\\'")}' and trashed=false`;
  const params = new URLSearchParams({
    q: query,
    fields: 'files(id,name)',
    pageSize: '100',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const searchResponse = await driveRequest(token, `${DRIVE_API}/files?${params}`);
  const { files = [] } = await searchResponse.json();
  if (files.length === 0) {
    throw new Error(`Could not find ${fileName} in the configured Drive folder. Pull Drive data again and retry.`);
  }
  if (files.length > 1) {
    throw new Error(`More than one Drive file is named ${fileName}; no file was changed.`);
  }

  const response = await driveRequest(
    token,
    `${UPLOAD_API}/files/${encodeURIComponent(files[0].id)}?uploadType=media&supportsAllDrives=true`,
    { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: raw }
  );
  return response.json();
}

async function saveJson() {
  if (!selectedFileName) return;
  errorElement.classList.add('hidden');
  saveButton.disabled = true;
  saveButton.textContent = 'Saving…';
  statusElement.textContent = '';

  try {
    const document = JSON.parse(editor.value);
    if (!document || typeof document !== 'object' || Array.isArray(document)) {
      throw new Error('The JSON must contain a single object.');
    }
    const raw = `${JSON.stringify(document, null, 2)}\n`;
    const token = getDriveSession();
    const config = JSON.parse(localStorage.getItem(DRIVE_CONFIG_KEY) || '{}');
    const folderId = await resolveActivityFolder(token, String(config.folderId || ''));

    // Update Drive first; only write the local backup if the remote save succeeded.
    await updateDriveFile(token, folderId, selectedFileName, raw);
    const records = JSON.parse(localStorage.getItem(ACTIVITY_STORE_KEY) || '{}');
    records[selectedFileName] = raw;
    localStorage.setItem(ACTIVITY_STORE_KEY, JSON.stringify(records));

    statusElement.textContent = 'Saved to Google Drive and local backup.';
    closeEditor();
    window.location.reload();
  } catch (error) {
    showError(error.message || 'Could not save JSON.');
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = 'Save JSON';
  }
}

document.addEventListener('click', event => {
  console.log("ok..")
  const openButton = event.target.closest('#edit-json-open');
  if (openButton) {
    try {
      if (!localStorage.getItem(TOKEN_KEY)) throw new Error('Sign in with Google before editing Drive JSON.');
      openEditor(window.__selectedActivityFileName || '');
    } catch (error) {
      showError(error.message);
      if (modal) {
        modal.classList.remove('hidden');
        modal.classList.add('flex');
      }
    }
  }
  if (event.target.closest('#json-close, #json-cancel') || event.target === modal) closeEditor();
  if (event.target.closest('#json-save')) saveJson();
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && modal && !modal.classList.contains('hidden')) closeEditor();
});
