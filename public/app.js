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

function resetPhotos() {
  photos.forEach((_, slot) => {
    const previewEl = document.getElementById(`preview-${slot}`);
    if (previewEl?.src) URL.revokeObjectURL(previewEl.src);
    if (previewEl) previewEl.src = '';
    document.getElementById(`slot-${slot}`)?.classList.remove('photo-slot--captured');
  });
  photos.clear();
  const confirmBtn = document.getElementById('btn-confirm-photos');
  confirmBtn.disabled = true;
  confirmBtn.textContent = 'Confirm photos';
}

// --- Confirm photos → early scene-analysis trigger ---
document.getElementById('btn-confirm-photos').addEventListener('click', async () => {
  document.getElementById('location-error').setAttribute('hidden', '');
  const btn = document.getElementById('btn-confirm-photos');
  btn.disabled = true;
  btn.textContent = 'Getting location\u2026';

  let lat = null, lng = null;
  if (navigator.geolocation) {
    try {
      const geoPromise = new Promise((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, { timeout: 7_000, maximumAge: 60_000 })
      );
      const timeoutPromise = new Promise((_, rej) =>
        setTimeout(() => rej({ code: 3, message: 'location timeout' }), 8_000)
      );
      const pos = await Promise.race([geoPromise, timeoutPromise]);
      lat = pos.coords.latitude;
      lng = pos.coords.longitude;
    } catch (err) {
      if (err?.code === 1) {
        btn.disabled = false;
        btn.textContent = 'Confirm photos';
        document.getElementById('location-error').removeAttribute('hidden');
        document.getElementById('location-denied-hint').setAttribute('hidden', '');
        document.getElementById('location-denied-instructions').textContent = '';
        return;
      }
      // timeout or unavailable — proceed without location
      console.warn('Location unavailable, continuing without:', err?.message ?? err);
    }
  }

  btn.textContent = 'Sending\u2026';

  const form = new FormData();
  form.append('photo_1', photos.get(1), 'photo_1.jpg');
  if (photos.has(2)) form.append('photo_2', photos.get(2), 'photo_2.jpg');
  if (photos.has(3)) form.append('photo_3', photos.get(3), 'photo_3.jpg');
  if (lat !== null) form.append('lat', lat);
  if (lng !== null) form.append('lng', lng);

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

// --- Allow location button ---
function _locationDeniedInstructions() {
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isIOS) {
    return 'Tap the \u00AA or lock icon in the address bar \u2192 Website Settings \u2192 Location \u2192 Allow. Then reload. You\'ll need to retake your photos.';
  }
  return 'Tap the lock icon in the address bar \u2192 Permissions \u2192 Location \u2192 Allow. Then reload. You\'ll need to retake your photos.';
}

document.getElementById('btn-allow-location').addEventListener('click', async () => {
  const btn = document.getElementById('btn-allow-location');
  btn.disabled = true;
  btn.textContent = 'Requesting\u2026';
  try {
    const geoPromise = new Promise((res, rej) =>
      navigator.geolocation.getCurrentPosition(res, rej, { timeout: 7_000, maximumAge: 60_000 })
    );
    const timeoutPromise = new Promise((_, rej) =>
      setTimeout(() => rej({ code: 3, message: 'location timeout' }), 8_000)
    );
    await Promise.race([geoPromise, timeoutPromise]);
    document.getElementById('location-error').setAttribute('hidden', '');
    document.getElementById('btn-confirm-photos').click();
  } catch (err) {
    btn.disabled = false;
    btn.textContent = 'Allow location';
    if (err?.code === 1) {
      document.getElementById('location-denied-instructions').textContent = _locationDeniedInstructions();
      document.getElementById('location-denied-hint').removeAttribute('hidden');
    }
  }
});

document.getElementById('btn-reload-page').addEventListener('click', () => {
  window.location.reload();
});

// ===== INPUTS SCREEN =====

const GEAR_KEY = 'photo_director_gear';
const LAST_INPUTS_KEY = 'photo_director_inputs';

let _gearList = (() => { try { return JSON.parse(localStorage.getItem(GEAR_KEY) || '[]'); } catch { return []; } })();
let _selectedGear = new Set();
let _sessionType = null;
let _subjectCount = null;
let _subjectGenders = {};

// --- Gear ---

function saveGearList() {
  localStorage.setItem(GEAR_KEY, JSON.stringify(_gearList));
}

function renderGearList() {
  const container = document.getElementById('gear-list');
  container.innerHTML = '';
  _gearList.forEach(name => {
    const row = document.createElement('div');
    row.className = 'gear-item';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gear-item__btn' + (_selectedGear.has(name) ? ' gear-item__btn--active' : '');
    btn.textContent = name;
    btn.addEventListener('click', () => {
      if (_selectedGear.has(name)) {
        _selectedGear.delete(name);
      } else {
        _selectedGear.add(name);
      }
      btn.classList.toggle('gear-item__btn--active', _selectedGear.has(name));
      updateStartButton();
    });

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'gear-item__delete';
    del.innerHTML = '&times;';
    del.setAttribute('aria-label', `Remove ${name}`);
    del.addEventListener('click', () => {
      _gearList = _gearList.filter(g => g !== name);
      _selectedGear.delete(name);
      saveGearList();
      renderGearList();
      updateStartButton();
    });

    row.appendChild(btn);
    row.appendChild(del);
    container.appendChild(row);
  });
}

function openGearForm() {
  document.getElementById('gear-add-form').removeAttribute('hidden');
  document.getElementById('btn-add-gear').setAttribute('hidden', '');
  document.getElementById('gear-add-input').focus();
}

function closeGearForm() {
  document.getElementById('gear-add-input').value = '';
  document.getElementById('gear-add-form').setAttribute('hidden', '');
  document.getElementById('btn-add-gear').removeAttribute('hidden');
}

document.getElementById('btn-add-gear').addEventListener('click', openGearForm);

document.getElementById('gear-add-input').addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.preventDefault(); closeGearForm(); }
});

document.getElementById('gear-add-form').addEventListener('submit', e => {
  e.preventDefault();
  const input = document.getElementById('gear-add-input');
  const name = input.value.trim();
  if (!name) { closeGearForm(); return; }
  if (!_gearList.includes(name)) {
    _gearList.push(name);
    saveGearList();
  }
  _selectedGear.add(name);
  closeGearForm();
  renderGearList();
  updateStartButton();
});

// --- Session type chips (single-select) ---

document.querySelectorAll('#chip-session-type .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#chip-session-type .chip').forEach(c => c.classList.remove('chip--active'));
    chip.classList.add('chip--active');
    _sessionType = chip.dataset.value;
    updateStartButton();
  });
});

// --- Subject count chips (single-select) ---

document.querySelectorAll('#chip-subjects .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#chip-subjects .chip').forEach(c => c.classList.remove('chip--active'));
    chip.classList.add('chip--active');
    _subjectCount = chip.dataset.value;
    renderGenderPickers();
    updateStartButton();
  });
});

// --- Per-subject gender pickers ---

function renderGenderPickers() {
  const container = document.getElementById('subject-genders');
  const pickers = document.getElementById('subject-gender-pickers');
  const count = parseInt(_subjectCount);
  if (isNaN(count) || count < 1) {
    container.setAttribute('hidden', '');
    pickers.innerHTML = '';
    _subjectGenders = {};
    return;
  }
  _subjectGenders = {};
  pickers.innerHTML = '';
  for (let i = 1; i <= count; i++) {
    const row = document.createElement('div');
    row.className = 'subject-gender-row';

    const label = document.createElement('div');
    label.className = 'subject-gender-label';
    label.textContent = count === 1 ? 'Gender (optional)' : `Subject ${i} gender (optional)`;
    row.appendChild(label);

    const chipRow = document.createElement('div');
    chipRow.className = 'chip-row';
    ['Woman', 'Man', 'Non-binary'].forEach(g => {
      const c = document.createElement('button');
      c.type = 'button';
      c.className = 'chip';
      c.textContent = g;
      c.addEventListener('click', () => {
        const isActive = c.classList.contains('chip--active');
        chipRow.querySelectorAll('.chip').forEach(x => x.classList.remove('chip--active'));
        if (!isActive) {
          c.classList.add('chip--active');
          _subjectGenders[i] = g.toLowerCase();
        } else {
          delete _subjectGenders[i];
        }
      });
      chipRow.appendChild(c);
    });

    row.appendChild(chipRow);
    pickers.appendChild(row);
  }
  container.removeAttribute('hidden');
}

// --- Validation ---

function updateStartButton() {
  document.getElementById('btn-confirm-inputs').disabled =
    _selectedGear.size === 0 || !_sessionType || !_subjectCount;
}

// --- Build subjects string for Director ---

function buildSubjectsString() {
  if (_subjectCount === 'group') return 'group';
  const count = parseInt(_subjectCount);
  const genders = [];
  for (let i = 1; i <= count; i++) {
    if (_subjectGenders[i]) genders.push(_subjectGenders[i]);
  }
  const noun = count === 1 ? 'subject' : 'subjects';
  return genders.length ? `${count} ${noun}: ${genders.join(', ')}` : `${count} ${noun}`;
}

// --- Save / restore session inputs ---

function saveLastInputs() {
  localStorage.setItem(LAST_INPUTS_KEY, JSON.stringify({
    sessionType: _sessionType,
    subjectCount: _subjectCount,
    selectedGear: [..._selectedGear],
    mood: document.getElementById('input-mood').value.trim(),
  }));
}

function restoreLastInputs() {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_INPUTS_KEY) || 'null');
    if (saved?.selectedGear) {
      _selectedGear = new Set(saved.selectedGear.filter(g => _gearList.includes(g)));
    }
    if (saved?.sessionType) {
      const chip = document.querySelector(`#chip-session-type .chip[data-value="${saved.sessionType}"]`);
      if (chip) { chip.classList.add('chip--active'); _sessionType = saved.sessionType; }
    }
    if (saved?.subjectCount) {
      const chip = document.querySelector(`#chip-subjects .chip[data-value="${saved.subjectCount}"]`);
      if (chip) { chip.classList.add('chip--active'); _subjectCount = saved.subjectCount; renderGenderPickers(); }
    }
    if (saved?.mood) document.getElementById('input-mood').value = saved.mood;
  } catch {}
  renderGearList();
  updateStartButton();
}

restoreLastInputs();

// ===== GENERATE: SSE CONSUMER =====

let _parsedCards = [];
let _currentCardIndex = 0;
let _readyCardCount = 0;
let _streamDone = false;
let _waitingForNextCard = false;

document.getElementById('btn-confirm-inputs').addEventListener('click', async () => {
  const btn = document.getElementById('btn-confirm-inputs');
  btn.disabled = true;
  saveLastInputs();

  const sessionId = getSessionId();
  if (!sessionId) { updateStartButton(); return; }

  const form = new FormData();
  form.append('gear', [..._selectedGear].join(', '));
  form.append('session_type', _sessionType);
  form.append('subjects', buildSubjectsString());
  const mood = document.getElementById('input-mood').value.trim();
  if (mood) form.append('mood', mood);

  show('screen-waiting');
  document.getElementById('waiting-message').textContent = 'Analyzing photos\u2026';

  let buffer = '';
  _parsedCards = [];
  _currentCardIndex = 0;
  _readyCardCount = 0;
  _streamDone = false;
  _waitingForNextCard = false;

  const MAX_RETRIES = 2;
  let attempt = 0;

  while (attempt <= MAX_RETRIES) {
    let reader;
    try {
      const res = await fetch(`/api/session/${sessionId}/generate`, { method: 'POST', body: form });
      if (res.status >= 500) {
        attempt++;
        if (attempt > MAX_RETRIES) throw new Error(`Server error ${res.status}`);
        await new Promise(r => setTimeout(r, 1000 * attempt));
        continue;
      }
      if (!res.ok) throw new Error(`Server error ${res.status}`);

      reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';
      let streamError = false;

      outer: while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        const lines = sseBuffer.split('\n');
        sseBuffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          let event;
          try { event = JSON.parse(line.slice(6)); } catch (e) { console.warn('SSE parse error:', e); continue; }
          if (event.type === 'status') {
            document.getElementById('waiting-message').textContent = event.message;
          } else if (event.type === 'chunk') {
            buffer += event.text;
          } else if (event.type === 'card_ready') {
            _readyCardCount = event.card_number;
            _parsedCards = parseCards(buffer);
            if (event.card_number === 1) {
              _currentCardIndex = 0;
              showCard(0);
            } else if (_waitingForNextCard && _parsedCards[_currentCardIndex]) {
              _waitingForNextCard = false;
              showCard(_currentCardIndex);
            } else if (_parsedCards[_currentCardIndex + 1]) {
              showNextReadyBadge();
            }
          } else if (event.type === 'error') {
            show('screen-inputs');
            updateStartButton();
            alert(event.message);
            streamError = true;
            break outer;
          } else if (event.type === 'done') {
            _streamDone = true;
            _parsedCards = parseCards(buffer);
            if (_parsedCards.length === 0) {
              show('screen-inputs');
              updateStartButton();
              alert('No cards were generated. Please try again.');
              streamError = true;
              break outer;
            }
            const onCardScreen = !document.getElementById('screen-card').hasAttribute('hidden');
            if (_waitingForNextCard && _parsedCards[_currentCardIndex]) {
              _waitingForNextCard = false;
              showCard(_currentCardIndex);
            } else if (onCardScreen) {
              updateCardLabel();
            } else {
              _currentCardIndex = 0;
              showCard(0);
            }
            break outer;
          }
        }
      }
      if (!streamError) break; // success
      break; // application-level error — don't retry
    } catch (err) {
      const isTransient = err instanceof TypeError; // network error
      attempt++;
      if (isTransient && attempt <= MAX_RETRIES) {
        console.warn(`Generation attempt ${attempt} failed, retrying…`, err);
        await new Promise(r => setTimeout(r, 1000 * attempt));
        continue;
      }
      console.error('Generation failed:', err);
      show('screen-inputs');
      updateStartButton();
      alert(`Generation failed: ${err.message}`);
      break;
    } finally {
      if (reader) { try { reader.cancel(); } catch { /* ignore */ } }
    }
  }
});

// ===== CARD DISPLAY =====

function parseCards(text) {
  return text.split(/\n---\n/).map(s => s.trim()).filter(s => s).map(section => ({
    environment: extractBullets(section, 'Environment'),
    posing: extractBullets(section, 'Posing'),
    camera: extractBullets(section, 'Camera'),
  }));
}

function extractBullets(text, heading) {
  // matches **Heading** or ### Heading, case-insensitive
  const pattern = `(?:\\*\\*${heading}\\*\\*|#{1,3}\\s*${heading})([\\s\\S]*?)(?=\\n(?:\\*\\*|#{1,3}\\s)|$)`;
  const m = text.match(new RegExp(pattern, 'i'));
  if (!m) return [];
  return m[1].trim().split('\n').map(l => l.replace(/^-\s*/, '').trim()).filter(l => l);
}

function renderBullets(id, bullets) {
  const ul = document.getElementById(id);
  ul.innerHTML = '';
  bullets.forEach(text => {
    const li = document.createElement('li');
    li.textContent = text;
    ul.appendChild(li);
  });
}

function showCard(index) {
  const card = _parsedCards[index];
  if (!card) return;
  const label = _streamDone
    ? `Card ${index + 1} of ${_parsedCards.length}`
    : `Card ${index + 1}`;
  document.getElementById('card-label').textContent = label;
  const badge = document.getElementById('card-ready-badge');
  if (_parsedCards[index + 1]) {
    badge.removeAttribute('hidden');
  } else {
    badge.setAttribute('hidden', '');
  }
  resetFeedbackButtons();
  renderBullets('card-environment', card.environment);
  renderBullets('card-posing', card.posing);
  renderBullets('card-camera', card.camera);
  const isLast = _streamDone && index + 1 >= _parsedCards.length;
  document.getElementById('btn-card-done').textContent = isLast ? 'Done \u2192' : 'Next \u2192';
  show('screen-card');
}

function showNextReadyBadge() {
  document.getElementById('card-ready-badge').removeAttribute('hidden');
}

function updateCardLabel() {
  const total = _parsedCards.length;
  document.getElementById('card-label').textContent = `Card ${_currentCardIndex + 1} of ${total}`;
  const isLast = _currentCardIndex + 1 >= total;
  document.getElementById('btn-card-done').textContent = isLast ? 'Done \u2192' : 'Next \u2192';
  if (!_parsedCards[_currentCardIndex + 1]) {
    document.getElementById('card-ready-badge').setAttribute('hidden', '');
  }
}

// ===== FEEDBACK =====

let _feedbackInFlight = false;

function postFeedback(type) {
  if (_feedbackInFlight) return;
  const sessionId = getSessionId();
  if (!sessionId) return;
  _feedbackInFlight = true;
  const form = new FormData();
  form.append('card_index', _currentCardIndex);
  form.append('type', type);
  fetch(`/api/session/${sessionId}/feedback`, { method: 'POST', body: form })
    .then(r => { if (!r.ok) console.warn('Feedback not saved:', r.status); })
    .catch(err => console.warn('Feedback request failed:', err))
    .finally(() => { _feedbackInFlight = false; });
}

function resetFeedbackButtons() {
  _feedbackInFlight = false;
  document.getElementById('btn-thumbs-up').classList.remove('btn--active');
  document.getElementById('btn-thumbs-down').classList.remove('btn--active');
  document.getElementById('btn-shot-done').classList.remove('btn--active');
}

document.getElementById('btn-thumbs-up').addEventListener('click', function () {
  const wasActive = this.classList.contains('btn--active');
  resetFeedbackButtons();
  if (!wasActive) {
    this.classList.add('btn--active');
    postFeedback('thumbs_up');
  }
});

document.getElementById('btn-thumbs-down').addEventListener('click', function () {
  const wasActive = this.classList.contains('btn--active');
  resetFeedbackButtons();
  if (!wasActive) {
    this.classList.add('btn--active');
    postFeedback('thumbs_down');
  }
});

document.getElementById('btn-shot-done').addEventListener('click', function () {
  const wasActive = this.classList.contains('btn--active');
  if (!wasActive) {
    this.classList.add('btn--active');
    postFeedback('shot_done');
  }
});

document.getElementById('btn-card-done').addEventListener('click', () => {
  _currentCardIndex++;
  if (_currentCardIndex < _parsedCards.length) {
    showCard(_currentCardIndex);
  } else if (!_streamDone) {
    _waitingForNextCard = true;
    document.getElementById('waiting-message').textContent = 'Loading next card\u2026';
    show('screen-waiting');
  } else {
    _parsedCards = [];
    _currentCardIndex = 0;
    resetPhotos();
    show('screen-photos');
  }
});
