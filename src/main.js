import { state } from './state/appState.js';
import { ACTIVITY_TYPES, DEFAULT_SELECTED_TYPES } from './data/activityTypes.js';
import { formatDateISO, parseISODate, addDays, getPeriodDateRange, TODAY } from './data/dates.js';
import { selectPeriodActivities } from './data/selectors.js';
import { createFileStore } from './storage/fileStore.js';
import { GoogleDriveClient } from './storage/googleDrive.js';
import { renderCalendar } from './calendar/render.js';
import { renderFilters, renderShell } from './ui/shell.js';
import { readGoogleDriveConfig, renderGoogleDriveControls } from './ui/googleDrive.js';

const app = document.querySelector('#app');
const store = createFileStore();
const googleDrive = new GoogleDriveClient();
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
async function showImage(imagePath){ 
  console.log("Image logic will come here")
  try {
      const item2= imagePath.replace("/uploads/","photos/")
      const imageUrl = await googleDrive.fetchImageObjectURL(item2);
      return (imageUrl)
  
  // // Directly bind this value to an HTML image node snippet
  // const imgElement = document.createElement('img');
  // imgElement.src = imageUrl;
  // document.body.appendChild(imgElement);
    
} catch (err) {
  console.error("Failed to load path asset", err);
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
  $('#view-title').textContent = { day: 'Day dock timeline', week: 'Weekly schedule', month: 'Monthly activity overview' }[state.view];
  renderCalendar(calendar, activities, state, { open: openDetail, openDay: iso => { state.currentDate = parseISODate(iso); state.view = 'day'; render(); } });
  window.lucide?.createIcons();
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

async function syncDrive(config = driveControls.readConfig()) {
  if (!googleDrive.isSignedIn) throw new Error('Sign in with Google before pulling Drive data.');
  const entries = await googleDrive.listActivities(config.folderId);
  store.replaceAll(entries);
  render();
  return entries.length;
}

 // 1. ADD the 'async' keyword here so you can use 'await' inside the method body
async function openDetail(fileName) {
  const raw = store.readFile(fileName);
  if (!raw) return;
  const item = JSON.parse(raw);
  state.selectedActivityId = fileName;

  // Set up a placeholder loading state while images fetch from Google Drive
  $('#detail-content').innerHTML = '<p class="text-sm text-slate-500 p-4">Loading data and images...</p>';

  let imgHTML = "";

  // 2. Fetch all images if they exist inside your item schema definition
  if (item.photos && Array.isArray(item.photos)) {
    try {
      // Map photos to array of active promises to download them concurrently
      const photoPromises = item.photos.map(async (photo) => {
        try {
          // ADD 'await' here to get the actual "blob:http://..." memory link
          const imageUrl = await showImage(photo); 
          return `<img src="${imageUrl}" class="activity-photo-clickable w-24 h-24 object-cover rounded border m-1 cursor-zoom-in hover:scale-105 transition-transform" alt="Activity Photo" style="width: 120px; height: 120px; object-fit: cover; margin: 4px; border-radius: 4px; cursor: zoom-in;" />`;
        } catch (err) {
          console.error(`Failed to load photo: ${photo}`, err);
          return ''; // Skip broken paths gracefully without breaking the layout
        }
      });

      // Wait for all image downloads to complete in the background
      const htmlFragments = await Promise.all(photoPromises);
      imgHTML = htmlFragments.join('');
    } catch (error) {
      console.error("Error processing activity assets:", error);
    }
  }

  // 3. Combine your activity metadata text AND the images into ONE single innerHTML assignment
  $('#detail-content').innerHTML = `
    <span class="inline-block rounded border px-2 py-1 text-xs ${ACTIVITY_TYPES[item.type]?.badge || ''}">
      ${escapeHtml(item.type || 'Inward')}
    </span>
    <h3 class="text-xl font-bold mt-1">${escapeHtml(item.title || item.message || 'Activity')}</h3>
    <p class="text-sm text-slate-600">${escapeHtml(item.date || '')} · ${escapeHtml(item.startTime || '')}–${escapeHtml(item.endTime || '')}</p>
    <p class="text-sm"><b>Dock:</b> ${escapeHtml(item.dock || 'Dock A1')}</p>
    <p class="text-sm"><b>Vehicle / crew:</b> ${escapeHtml(item.carrier || item.sender || 'Warehouse Team')}</p>
    <p class="text-sm"><b>Stone count:</b> ${Number(item.pallets ?? item.stoneCount) || 0} PC's</p>
    
    <!-- Render Image Gallery Section if images are present -->
    ${imgHTML ? `
      <div class="mt-3">
        <p class="text-sm font-semibold text-slate-700 mb-1">Activity Photos:</p>
        <div class="flex flex-wrap bg-slate-50 p-2 rounded-xl border border-slate-100">
          ${imgHTML}
        </div>
      </div>
    ` : ''}

    <p class="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm mt-3">${escapeHtml(item.notes || item.message || '')}</p>
    <p class="font-mono text-xs text-slate-500 mt-2">${escapeHtml(fileName)}</p>
  `;

  // Animate and display the details sidebar panel overlay
  $('#detail').classList.remove('translate-x-full');
  $('#detail-backdrop').classList.remove('hidden');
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

$('#today').addEventListener('click', () => { state.currentDate = parseISODate(TODAY); render(); });
$('#prev').addEventListener('click', () => { state.currentDate = state.view === 'day' ? addDays(state.currentDate, -1) : state.view === 'week' ? addDays(state.currentDate, -7) : new Date(state.currentDate.getFullYear(), state.currentDate.getMonth() - 1, 1); render(); });
$('#next').addEventListener('click', () => { state.currentDate = state.view === 'day' ? addDays(state.currentDate, 1) : state.view === 'week' ? addDays(state.currentDate, 7) : new Date(state.currentDate.getFullYear(), state.currentDate.getMonth() + 1, 1); render(); });
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => { state.view = button.dataset.view; render(); }));
$('#reset').addEventListener('click', () => { state.selectedTypes = new Set(DEFAULT_SELECTED_TYPES); render(); toast('Filters reset'); });
const modal = $('#activity-modal');
$('#create').addEventListener('click', () => { const form = $('#activity-form'); form.elements.date.value = formatDateISO(state.currentDate); modal.classList.remove('hidden'); modal.classList.add('flex'); form.elements.title.focus(); });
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
    modal.classList.add('hidden'); modal.classList.remove('flex');
    render();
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
    closeDetail(); render(); toast(`Deleted ${fileName}${googleDrive.isSignedIn ? ' from Drive' : ''}`);
  } catch (error) { toast(error.message); }
});
$('#detail-download').addEventListener('click', () => {
  if (!state.selectedActivityId) return;
  download(state.selectedActivityId, store.readFile(state.selectedActivityId));
});

render();
const params = new URLSearchParams(window.location.search);
if (params.has('provider') && params.get('provider') === 'gdrive') {
  driveControls.open();
  toast('Configure Google OAuth and sign in to pull Drive activities');
}
// Initialize Modal Event Handler Hooks once your DOM is ready
function initImagePopupHandlers() {
  const modal = $('#image-popup-modal') || document.getElementById('image-popup-modal');
  const popupImg = $('#popup-image') || document.getElementById('popup-image');

  if (!modal || !popupImg) return;

  // 1. Listen for clicks on images inside the detail container layout frame
  document.addEventListener('click', (event) => {
    // Check if the clicked target item is an activity photo node
    if (event.target.classList.contains('activity-photo-clickable')) {
      const sourceUrl = event.target.src;
      
      // Assign the active blob memory pointer link to the modal target node
      popupImg.src = sourceUrl;
      
      // Remove hidden configuration classes to trigger layout display animations
      modal.classList.remove('hidden');
      setTimeout(() => {
        modal.classList.remove('opacity-0');
      }, 10);
    }
  });

  // 2. Hide modal window view on click outside the image canvas boundary line
  modal.addEventListener('click', (event) => {
    // If the click lands exactly on the backdrop layer panel or close button, hide it
    if (event.target === modal || event.target.id === 'close-popup') {
      modal.classList.add('opacity-0');
      
      // Delay appending hidden state until the opacity fade-out finish transition completes
      setTimeout(() => {
        modal.classList.add('hidden');
        popupImg.src = ''; // Flush image source to optimize memory allocation
      }, 300);
    }
  });

  // 3. Accessibility: Close modal panel if user hits the Escape keyboard key
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !modal.classList.contains('hidden')) {
      modal.click();
    }
  });
}

// Call the initializer rule directly when launching your application
initImagePopupHandlers();
