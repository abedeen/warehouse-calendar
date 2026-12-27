import { state } from './state/appState.js';
import { ACTIVITY_TYPES, DEFAULT_SELECTED_TYPES } from './data/activityTypes.js';
import { formatDateISO, parseISODate, addDays, getPeriodDateRange, TODAY } from './data/dates.js';
import { selectPeriodActivities } from './data/selectors.js';
import { createFileStore } from './storage/fileStore.js';
import { GoogleDriveClient } from './storage/googleDrive.js';
import { createDrivePeriodSync } from './storage/drivePeriodSync.js';
import { renderCalendar } from './calendar/render.js';
import { renderFilters, renderShell } from './ui/shell.js';
import { readGoogleDriveConfig, renderGoogleDriveControls } from './ui/googleDrive.js';

const app = document.querySelector('#app');
const store = createFileStore();
const googleDrive = new GoogleDriveClient();
const periodSync = createDrivePeriodSync(store, googleDrive);
const driveConfig = readGoogleDriveConfig();
store.initialize();
renderShell(app);
const $ = selector => document.querySelector(selector);
const calendar = $('#calendar');
let toastTimer;

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.remove('translate-y-20', 'opacity-0');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('translate-y-20', 'opacity-0'), 3000);
}

async function showImage(imagePath) {
  try {
    // const item2 = imagePath.replace('/uploads/', 'photos/');
    // const cleanPath = String(imagePath || '').replace(/^\/+/, '');

    return await googleDrive.fetchImageObjectURL(imagePath);
  } catch (err) {
    console.error('Failed to load path asset', err);
  }
}

function visibleActivities() { return selectPeriodActivities(store.listActivities(), state); }
function render() {
  const range = getPeriodDateRange(state.currentDate, state.view);
  const current = state.currentDate;
  $('#date-label').textContent = state.view === 'month'
    ? current.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : state.view === 'week' ? `${range.start} – ${range.end}`
      : current.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  document.querySelectorAll('[data-view]').forEach(button => {
    button.className = `view-button rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${button.dataset.view === state.view ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-700'}`;
  });
  renderFilters($('#filters'), state, type => {
    state.selectedTypes.has(type) ? state.selectedTypes.delete(type) : state.selectedTypes.add(type);
    render();
  });
  const activities = visibleActivities();
  const inbound = activities.filter(item => item.type === 'Inward');
  const outbound = activities.filter(item => item.type === 'Outward');
  $('#inbound-count').textContent = inbound.length;
  $('#inbound-pieces').textContent = `${inbound.reduce((sum, item) => sum + item.pallets, 0)} PC's`;
  $('#outbound-count').textContent = outbound.length;
  $('#outbound-pieces').textContent = `${outbound.reduce((sum, item) => sum + item.pallets, 0)} PC's`;
  $('#activity-count').textContent = `Showing ${activities.length} ${activities.length === 1 ? 'activity' : 'activities'}`;
  $('#view-title').textContent = { day: 'Day Gate timeline', week: 'Weekly schedule', month: 'Monthly activity overview' }[state.view];
  renderCalendar(calendar, activities, state, {
    open: openDetail,
    openDay: async iso => {
      state.currentDate = parseISODate(iso);
      state.view = 'day';
      render();
     // periodSync.schedule(true);
       try {
    await syncDrive(driveControls.readConfig());
  } catch (error) {
    toast(error.message);
  }
    },
  });
  window.lucide?.createIcons();
}

async function syncDrive(config = driveControls.readConfig()) {
  if (!googleDrive.isSignedIn) throw new Error('Sign in with Google before pulling Drive data.');
  const entries = await googleDrive.listActivities(config.folderId);
  store.replaceAll(entries);
  render();
  await periodSync.syncVisiblePeriod(true);
  return entries.length;
}

const driveControls = renderGoogleDriveControls(app, {
  toast,
  isSignedIn: () => googleDrive.isSignedIn,
  signIn: async config => {
    await googleDrive.signIn(config.clientId);
    driveControls.setStatus('Authenticated · Pulling Drive files…', true);
    await syncDrive(config);
  },
  sync: syncDrive,
  signOut: () => googleDrive.signOut(),
}, driveConfig);

async function openDetail(fileName) {

  state.selectedActivityId = fileName;
  const detailContent = $('#detail-content');
  $('#detail').classList.remove('translate-x-full');
  $('#detail-backdrop').classList.remove('hidden');
  const el = document.getElementById('image-list-html');

if (el) {
  el.innerHTML = `   
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="#e5e7eb" stroke-width="3"></circle>
        <path d="M21 12a9 9 0 0 0-9-9" stroke="#2563eb" stroke-width="3" stroke-linecap="round">
          <animateTransform
            attributeName="transform"
            type="rotate"
            from="0 12 12"
            to="360 12 12"
            dur="0.8s"
            repeatCount="indefinite"
          />
        </path>
      </svg>
      <span>Loading images...</span>
    
  `;
 
} else {
  console.warn('#image-list-html is not in the DOM yet');
}


  // detailContent.innerHTML = '<p role="status" aria-live="polite" class="text-sm text-slate-500 p-4">Loading activity and photos…</p>';

  try {
    let raw = store.readFile(fileName);
    // if (googleDrive.isSignedIn) {
    //   const { folderId } = driveControls.readConfig();
    //   if (folderId) {
    //     const driveRaw = await googleDrive.fetchActivity(fileName, folderId);
    //     if (driveRaw) raw = driveRaw;
    //   }
    // }
    if (!raw) throw new Error(`Activity data is not available for ${fileName}.`);

    const item = JSON.parse(raw);
    let imgHTML = '';
    if (Array.isArray(item.photos)) {
  const photoPromises = item.uploaded_files.map(async photo => {
    try {
      //const rawPath = typeof photo === 'string' ? photo : photo?.imagePath || photo?.path || '';
      //const cleanPath = String(rawPath).replace(/^\/+/, '');
      console.log('photoId:', photo.id);
      console.log('photoName:', photo.name);
      const imageUrl = await showImage(photo.id);
      // console.log('imageUrl:', imageUrl);
      if (!imageUrl) return '';

      //const isVideo = /\.(mp4|webm|mov)(\?.*)?$/i.test(cleanPath);
      //if (isVideo) {
        return `<video src="${imageUrl}#t=0.5" class="activity-photo-clickable w-24 h-24 object-cover rounded border m-1 cursor-zoom-in hover:scale-105 transition-transform bg-black" muted playsinline preload="auto" aria-label="Activity Video"></video>`;
      //}

    //  return `<img src="${imageUrl}" class="activity-photo-clickable w-24 h-24 object-cover rounded border m-1 cursor-zoom-in hover:scale-105 transition-transform" alt="Activity Photo">`;
    } catch (err) {
      console.error(`Failed to load photo: ${photo}`, err);
      return '';
    }
  });
  imgHTML = (await Promise.all(photoPromises)).join('');
}


    detailContent.innerHTML = `
      <span class="inline-block rounded border px-2 py-1 text-xs ${ACTIVITY_TYPES[item.type]?.badge || ''}">
        ${ACTIVITY_TYPES[item.type].ui}
      </span>
      <div class="mt-3">
        <p class="text-sm font-semibold text-slate-700 mb-1">Activity Photos:</p>
        <div id="image-list-html" class="flex flex-wrap bg-slate-50 p-2 rounded-xl border border-slate-100">${imgHTML}</div>
      </div>
      <p class="text-sm text-slate-600 font-bold mt-1">${escapeHtml(item.title || item.message || 'Activity')}</p>
      <p class="text-sm text-slate-600">${escapeHtml(item.date || '')} · ${escapeHtml(item.startTime || '')}–${escapeHtml(item.endTime || '')}</p>
      <p class="text-sm"><b>Location:</b> Gate Camera</p>
      <p class="text-sm"><b>Clip Recorder BY:</b> ${escapeHtml(item.carrier || item.sender || 'Warehouse Team')}</p>
      <p class="text-sm"><b>Manual Stone count:</b> ${Number(item.pallets ?? item.stoneCount) || 0} PC's</p>
      <p class="text-sm"><b>AI Stone count:</b> ${Number(item.pallets ?? item.stoneCount) || 0} PC's</p>
    `;
  } catch (error) {
    console.error(`Could not load activity details for ${fileName}`, error);
    detailContent.innerHTML = `<p role="alert" class="p-4 text-sm text-red-700">${escapeHtml(error.message || 'Could not load activity details.')}</p>`;
    toast(error.message || 'Could not load activity details.');
  }
}

function closeDetail() {
  $('#detail').classList.add('translate-x-full');
  $('#detail-backdrop').classList.add('hidden');
  state.selectedActivityId = null;
}

function download(fileName, raw) {
  if (!raw) return;
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  const anchor = Object.assign(document.createElement('a'), { href: url, download: fileName });
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function escapeHtml(value = '') { return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }

$('#today').addEventListener('click', async () => {
  state.currentDate = parseISODate(TODAY);
  render();
 // periodSync.schedule(true);
   try {
    await syncDrive(driveControls.readConfig());
  } catch (error) {
    toast(error.message);
  }
});

$('#prev').addEventListener('click', async () => {
  state.currentDate = state.view === 'day' ? addDays(state.currentDate, -1) : state.view === 'week' ? addDays(state.currentDate, -7) : new Date(state.currentDate.getFullYear(), state.currentDate.getMonth() - 1, 1);
  render();
  // periodSync.schedule(true);
  try {
    await syncDrive(driveControls.readConfig());
  } catch (error) {
    toast(error.message);
  }
});

$('#next').addEventListener('click',async () => {
  state.currentDate = state.view === 'day' ? addDays(state.currentDate, 1) : state.view === 'week' ? addDays(state.currentDate, 7) : new Date(state.currentDate.getFullYear(), state.currentDate.getMonth() + 1, 1);
  render();
  //periodSync.schedule(true);
    try {
    await syncDrive(driveControls.readConfig());
  } catch (error) {
    toast(error.message);
  }
});

document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', async () => {
  state.view = button.dataset.view;
  render();
 // periodSync.schedule(true);
     try {
    await syncDrive(driveControls.readConfig());
  } catch (error) {
    toast(error.message);
  }
}));

$('#reset').addEventListener('click', () => { state.selectedTypes = new Set(DEFAULT_SELECTED_TYPES); render(); toast('Filters reset'); });
const modal = $('#activity-modal');
$('#create').addEventListener('click', () => {
  const form = $('#activity-form');
  form.elements.date.value = formatDateISO(state.currentDate);
  modal.classList.remove('hidden');
  modal.classList.add('flex');
});
modal.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => { modal.classList.add('hidden'); modal.classList.remove('flex'); }));

$('#activity-form').addEventListener('submit', async event => {
  event.preventDefault();
  const formEl = event.currentTarget;
  const form = new FormData(formEl);
  const activity = Object.fromEntries(form.entries());
  activity.id = String(Date.now());
  activity.pallets = Number(activity.pallets) || 0;
  activity.stoneCount = String(activity.pallets);
  activity.invoice = false;
  activity.message = `${activity.type.toUpperCase()}\n${activity.title}`;
  try {
    const created = store.writeActivity(activity);
    if (googleDrive.isSignedIn) {
      const config = driveControls.readConfig();
      await googleDrive.uploadActivity(config.folderId, created.fileName, JSON.parse(store.readFile(created.fileName)));
    }
    state.selectedTypes.add(created.type);
    state.currentDate = parseISODate(created.date);
    state.view = 'day';
    formEl.reset();
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    render();
    state.currentDate = parseISODate(iso);
  state.view = 'day';
  render();
  // periodSync.schedule(true);
  try {
    await syncDrive(driveControls.readConfig());
  } catch (error) {
    toast(error.message);
  }
    toast(googleDrive.isSignedIn ? `Added ${created.fileName} to Google Drive` : `Added ${created.fileName} to this browser`);
  } catch (error) { toast(error.message); }
});

$('#detail-close').addEventListener('click', closeDetail);
$('#detail-backdrop').addEventListener('click', closeDetail);
$('#delete').addEventListener('click', async () => {
  if (!state.selectedActivityId) return;
  const fileName = state.selectedActivityId;
  try {
    if (googleDrive.isSignedIn) await googleDrive.deleteActivity(fileName);
    store.deleteActivity(fileName);
    closeDetail();
    render();
     try {
        await syncDrive(driveControls.readConfig());
      } catch (error) {
        toast(error.message);
      }
    toast(`Deleted ${fileName}${googleDrive.isSignedIn ? ' from Drive' : ''}`);
  } catch (error) { toast(error.message); }
});

$('#detail-download').addEventListener('click', () => {
  if (!state.selectedActivityId) return;
  download(state.selectedActivityId, store.readFile(state.selectedActivityId));
});

render();
//periodSync.schedule(true);
if (googleDrive.isSignedIn) {
  syncDrive(driveControls.readConfig())
    .catch(error => toast(error.message));
}

const params = new URLSearchParams(window.location.search);
if (params.has('provider') && params.get('provider') === 'gdrive') {
  driveControls.open();
  toast('Configure Google OAuth and sign in to pull Drive activities');
}

function initImagePopupHandlers() {
  const modal = $('#image-popup-modal') || document.getElementById('image-popup-modal');
  const popupImg = $('#popup-image') || document.getElementById('popup-image');
  const popupVideo = $('#popup-video') || document.getElementById('popup-video');
  if (!modal || !popupImg) return;

  const resetMedia = () => {
    popupImg.src = '';
    popupImg.classList.add('hidden');
    if (popupVideo) {
      popupVideo.pause();
      popupVideo.removeAttribute('src');
      popupVideo.load();
      popupVideo.classList.add('hidden');
    }
  };

  document.addEventListener('click', event => {
    const media = event.target.closest('.activity-photo-clickable');
    if (!media) return;

    const rawSrc = media.getAttribute('src') || media.currentSrc || media.src || '';
    const isVideo = media.tagName === 'VIDEO' || rawSrc.includes('#t=');
    const cleanSrc = rawSrc.replace(/#t=[^#]*$/, '');

    resetMedia();

    if (isVideo && popupVideo) {
      popupVideo.src = cleanSrc;
      popupVideo.classList.remove('hidden');
      popupVideo.play().catch(() => {});
    } else {
      popupImg.src = cleanSrc;
      popupImg.classList.remove('hidden');
    }

    modal.classList.remove('hidden');
    setTimeout(() => modal.classList.remove('opacity-0'), 10);
  });

  modal.addEventListener('click', event => {
    if (event.target === modal || event.target.id === 'close-popup') {
      modal.classList.add('opacity-0');
      if (popupVideo) popupVideo.pause();
      setTimeout(() => {
        modal.classList.add('hidden');
        resetMedia();
      }, 300);
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !modal.classList.contains('hidden')) modal.click();
  });
}


initImagePopupHandlers();
