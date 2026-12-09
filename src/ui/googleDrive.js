const CONFIG_KEY = 'wms_google_drive_settings_v1';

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
          <button id="drive-close" type="button" class="rounded p-2 text-slate-500 hover:bg-slate-200" aria-label="Close">✕1</button>
        </header>
        <div class="space-y-4 p-6">
          <p class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">Use your Google OAuth Web Client ID and the ID of the WMS-Activities parent folder. If it contains a <code>data</code> folder, files are read from there; otherwise the selected folder is searched.</p>
          <label class="block text-xs font-semibold text-slate-700">Google OAuth Client ID<input id="drive-client-id" autocomplete="off" placeholder="xxxx.apps.googleusercontent.com" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-blue-500 focus:outline-none"></label>
          <label class="block text-xs font-semibold text-slate-700">WMS-Activities Folder ID<input id="drive-folder-id" autocomplete="off" placeholder="Google Drive folder ID" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-blue-500 focus:outline-none"></label>
          <p id="drive-status" role="status" class="min-h-5 text-xs text-slate-500">Not signed in</p>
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
  const clientInput = root.querySelector('#drive-client-id');
  const folderInput = root.querySelector('#drive-folder-id');
  localStorage.setItem('drive-folder-id', folderInput.value);
  const status = root.querySelector('#drive-status');
  clientInput.value = config.clientId || '';
  folderInput.value = config.folderId || '';

  function readConfig() {
    return { clientId: clientInput.value.trim(), folderId: folderInput.value.trim() };
  }
  function persistConfig() {
    const value = readConfig();
    try { localStorage.setItem(CONFIG_KEY, JSON.stringify(value)); } catch {}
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

// Run this during UI setup, after setStatus is defined.
const restoredSession = handlers.isSignedIn();
setStatus(
  restoredSession ? 'Authenticated · Session restored' : 'Not signed in',
  restoredSession
);

  root.querySelector('#drive-open').addEventListener('click', open);
  root.querySelector('#drive-close').addEventListener('click', close);
  modal.addEventListener('click', event => { if (event.target === modal) close(); });
  root.querySelector('#drive-signin').addEventListener('click', async () => {
    try {
      const saved = persistConfig();
      console.log("ok...")
      if (!saved.folderId) throw new Error('Enter your WMS-Activities folder ID first.');
      setStatus('Opening Google sign-in…');
     // console.log('Calling handlers.signIn with config:', saved);
      await handlers.signIn(saved);
      setStatus('Authenticated · Ready to pull data', true);
      close();
    } catch (error) {
      setStatus(error.message);
      handlers.toast(error.message);
    }
  });
  root.querySelector('#drive-sync').addEventListener('click', async () => {
    try {
      const saved = persistConfig();
      if (!saved.folderId) throw new Error('Enter your WMS-Activities folder ID first.');
      setStatus('Pulling JSON activity files from Drive…', handlers.isSignedIn());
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
  try { return JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}'); } catch { return {}; }
}
