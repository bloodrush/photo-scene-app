import { startCamera, stopCamera, captureFrame } from '/camera.js';

// --- DOM refs ---
const videoEl = document.getElementById('camera-view');
const canvasEl = document.getElementById('camera-canvas');
const cameraOverlay = document.getElementById('camera-overlay');
const cameraSlotLabel = document.getElementById('camera-slot-label');
const btnCapture = document.getElementById('btn-capture');

// --- State ---
const photos = new Map(); // 1|2|3 → Blob
let _cameraStream = null;
let _captureSlot = null;
let _sessionId = null;

// --- Screen management ---
export function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.setAttribute('hidden', ''));
  document.getElementById(id)?.removeAttribute('hidden');
}

export function getSessionId() { return _sessionId; }

// --- Init ---
show(localStorage.getItem('disclosure-accepted') ? 'screen-photos' : 'screen-disclosure');
console.log('Photo Director ready');

// --- Disclosure ---
document.getElementById('btn-disclosure-accept').addEventListener('click', () => {
  localStorage.setItem('disclosure-accepted', '1');
  show('screen-photos');
});

// --- Camera: open ---
async function openCameraForSlot(slot) {
  _captureSlot = slot;
  cameraSlotLabel.textContent = `Photo ${slot}`;
  btnCapture.disabled = true; // disabled until canplay fires inside startCamera
  try {
    _cameraStream = await startCamera(videoEl);
    btnCapture.disabled = false;
    cameraOverlay.removeAttribute('hidden');
  } catch (err) {
    alert(`Camera unavailable: ${err.message}`);
  }
}

// --- Camera: capture ---
btnCapture.addEventListener('click', async () => {
  btnCapture.disabled = true; // re-entrancy guard: prevent double-tap

  const blob = await captureFrame(videoEl, canvasEl);

  if (!blob) {
    // Video not ready yet — shouldn't happen since we wait for canplay, but guard anyway
    btnCapture.disabled = false;
    return;
  }

  stopCamera(_cameraStream);
  _cameraStream = null;
  cameraOverlay.setAttribute('hidden', '');

  const previewEl = document.getElementById(`preview-${_captureSlot}`);
  if (previewEl.src) URL.revokeObjectURL(previewEl.src); // avoid leak on retake
  previewEl.src = URL.createObjectURL(blob);

  photos.set(_captureSlot, blob);
  document.getElementById(`slot-${_captureSlot}`).classList.add('photo-slot--captured');
  updateConfirmButton();
});

// --- Camera: cancel ---
document.getElementById('btn-camera-cancel').addEventListener('click', () => {
  stopCamera(_cameraStream);
  _cameraStream = null;
  cameraOverlay.setAttribute('hidden', '');
});

// --- Photo slots ---
document.querySelectorAll('.photo-slot__take').forEach(btn =>
  btn.addEventListener('click', () => openCameraForSlot(+btn.dataset.slot))
);

document.querySelectorAll('.photo-slot__retake').forEach(btn =>
  btn.addEventListener('click', async () => {
    const slot = +btn.dataset.slot;
    photos.delete(slot);
    const previewEl = document.getElementById(`preview-${slot}`);
    if (previewEl.src) URL.revokeObjectURL(previewEl.src);
    previewEl.src = '';
    document.getElementById(`slot-${slot}`).classList.remove('photo-slot--captured');
    updateConfirmButton();
    await openCameraForSlot(slot);
  })
);

function updateConfirmButton() {
  document.getElementById('btn-confirm-photos').disabled = photos.size < 1;
}

// --- Confirm photos → early scene-analysis trigger ---
document.getElementById('btn-confirm-photos').addEventListener('click', async () => {
  const btn = document.getElementById('btn-confirm-photos');
  btn.disabled = true;
  btn.textContent = 'Sending…';

  let lat = 0, lng = 0;
  try {
    const pos = await new Promise((res, rej) =>
      navigator.geolocation.getCurrentPosition(res, rej, { timeout: 10_000, maximumAge: 60_000 })
    );
    lat = pos.coords.latitude;
    lng = pos.coords.longitude;
  } catch {
    // Step 4 adds proper blocking message; for now proceed without location
    console.warn('Location unavailable');
  }

  const form = new FormData();
  form.append('photo_1', photos.get(1), 'photo_1.jpg');
  if (photos.has(2)) form.append('photo_2', photos.get(2), 'photo_2.jpg');
  if (photos.has(3)) form.append('photo_3', photos.get(3), 'photo_3.jpg');
  form.append('lat', lat);
  form.append('lng', lng);

  try {
    const res = await fetch('/api/session/photos', { method: 'POST', body: form });
    if (!res.ok) throw new Error(`Server error ${res.status}`);
    const data = await res.json();
    _sessionId = data.session_id;
    show('screen-inputs');
  } catch (err) {
    console.error('Failed to upload photos:', err);
    btn.disabled = false;
    btn.textContent = 'Confirm photos';
    alert('Could not send photos. Please check your connection and try again.');
  }
});
