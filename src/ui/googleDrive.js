const CONFIG_KEY = 'wms_google_drive_settings_v1';
const ENV_CONFIG = {
  clientId: import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID?.trim() || '',
  folderId: import.meta.env.VITE_WMS_ACTIVITIES_FOLDER_ID?.trim() || '',
};

export function renderGoogleDriveControls(root, handlers, config) {
  const header = root.querySelector('header .mx-auto');
  const controls = document.createElement('div');
  controls.innerHTML = `
    <button id="drive-open" type="button" class="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700">
      <span id="drive-dot" class="h-2 w-2 rounded-full bg-amber-400"></span><i data-lucide="cloud" class="h-4 w-4 text-sky-400"></i><span id="drive-label">Google Drive</span>
    </button>
    <div id="drive-modal" class="fixed inset-0 z-50 hidden items-center justify-center bg-slate-950/60 p-4">
      <section class="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <header class="flex items-center justify-between border-b bg-slate-50 px-6 py-4">
          <div><h2 class="text-sm font-bold text-slate-900">Google Drive connection</h2><p class="mt-1 text-xs text-slate-500">Sign in, then import message-*.json files from your WMS folder.</p></div>
          <button id="drive-close" type="button" class="rounded p-2 text-slate-500 hover:bg-slate-200" aria-label="Close">✕</button>
        </header>
        <div class="space-y-4 p-6">
          <p class="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs leading-relaxed text-sky-900">Google Drive settings are managed through the app environment configuration.</p>
          <p id="drive-config-status" class="text-xs text-slate-600"></p>
          <p id="drive-status" role="status" aria-live="polite" class="min-h-5 text-xs text-slate-500">Not signed in</p>
          <div class="flex flex-wrap justify-end gap-2 border-t pt-4">
            <button id="drive-signout" type="button" class="mr-auto rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">Sign out</button>
            <button id="drive-signin" type="button" class="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500">Sign in with Google</button>
            <button id="drive-sync" type="button" class="hidden rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500">Pull Drive data</button>
          </div>
        </div>
      </section>
    </div>`;
  header.appendChild(controls);

  const modal = root.querySelector('#drive-modal');
  const status = root.querySelector('#drive-status');
  const configStatus = root.querySelector('#drive-config-status');
  let activeConfig = { ...config };
  localStorage.setItem('drive-folder-id', activeConfig.folderId || '');

  function readConfig() {
    return { ...activeConfig };
  }
  function persistConfig() {
    const value = readConfig();
    try { localStorage.setItem(CONFIG_KEY, JSON.stringify(value)); } catch {}
    if (value.folderId) localStorage.setItem('drive-folder-id', value.folderId);
    return value;
  }
  function open() {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    window.lucide?.createIcons();
  }
  function close() {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
  function setStatus(message, signedIn = false) {
    status.textContent = message;
    root.querySelector('#drive-dot').className =
      `h-2 w-2 rounded-full ${signedIn ? 'bg-emerald-400' : 'bg-amber-400'}`;
    root.querySelector('#drive-label').textContent =
      signedIn ? 'Google Drive · Connected' : 'Google Drive';
  }

  const missing = [];
  if (!activeConfig.clientId) missing.push('VITE_GOOGLE_OAUTH_CLIENT_ID');
  if (!activeConfig.folderId) missing.push('VITE_WMS_ACTIVITIES_FOLDER_ID');
  configStatus.textContent = missing.length
    ? `Missing environment setting${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Add them to your .env file and restart the app.`
    : 'OAuth Client ID and WMS-Activities folder are configured.';

  const restoredSession = handlers.isSignedIn();
  setStatus(restoredSession ? 'Authenticated · Session restored' : 'Not signed in', restoredSession);

  root.querySelector('#drive-open').addEventListener('click', open);
  root.querySelector('#drive-close').addEventListener('click', close);
  modal.addEventListener('click', event => { if (event.target === modal) close(); });

  root.querySelector('#drive-signin').addEventListener('click', async () => {
    try {
      const saved = persistConfig();
      if (!saved.clientId) throw new Error('Configure VITE_GOOGLE_OAUTH_CLIENT_ID in the app environment first.');
      if (!saved.folderId) throw new Error('Configure VITE_WMS_ACTIVITIES_FOLDER_ID in the app environment first.');
      setStatus('Opening Google sign-in…');
      await handlers.signIn(saved);
      setStatus('Authenticated · Ready to pull data', true);
      close();
    } catch (error) {
      setStatus(error.message, handlers.isSignedIn());
      handlers.toast(error.message);
    }
  });

  root.querySelector('#drive-sync').addEventListener('click', async () => {
    try {
      const saved = persistConfig();
      if (!saved.folderId) throw new Error('Configure VITE_WMS_ACTIVITIES_FOLDER_ID in the app environment first.');
      if (!handlers.isSignedIn()) throw new Error('Sign in with Google before pulling Drive data.');
      setStatus('Pulling JSON activity files from Drive…', true);
      const count = await handlers.sync(saved);
      setStatus(`Synced ${count} activity files`, true);
      handlers.toast(`Pulled ${count} activity files from Google Drive`);
      close();
    } catch (error) {
      setStatus(error.message, handlers.isSignedIn());
      handlers.toast(error.message);
    }
  });

  root.querySelector('#drive-signout').addEventListener('click', () => {
    handlers.signOut();
    setStatus('Signed out');
    handlers.toast('Google Drive signed out');
  });

  return { open, close, readConfig, setStatus };
}

export function readGoogleDriveConfig() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}'); } catch {}
  return {
    clientId: ENV_CONFIG.clientId || saved.clientId || '',
    folderId: ENV_CONFIG.folderId || saved.folderId || '',
  };
}
