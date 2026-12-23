(() => {
  'use strict';

  const STORAGE_KEY = 'diktator_v1_state';
  const DRIVE_SETTINGS_KEY = 'diktator_v1_drive_settings';
  const STORAGE_VERSION = 1;
  const RESTART_DELAY_MS = 200;
  const NETWORK_RETRY_DELAY_MS = 600;
  const MAX_NETWORK_RETRIES = 3;
  const EXACT_DEDUP_WINDOW_MS = 3500;
  const PREFIX_DEDUP_WINDOW_MS = 3000;
  const MAX_UNDO_STEPS = 25;

  const STATUS_LABELS = {
    ready: 'Klar',
    listening: 'Lytter…',
    error: 'Feil',
    unsupported: 'Ikke støttet'
  };

  const SpeechRecognitionCtor =
    window.SpeechRecognition || window.webkitSpeechRecognition || null;

  // DOM references
  const dom = {
    gbnrInput: document.getElementById('gbnr-input'),
    statusBadge: document.getElementById('status-badge'),
    statusText: document.getElementById('status-text'),
    wordCount: document.getElementById('word-count'),
    btnSettings: document.getElementById('btn-settings'),
    noteTextarea: document.getElementById('note-textarea'),
    interimText: document.getElementById('interim-text'),
    btnParagraph: document.getElementById('btn-paragraph'),
    btnBullet: document.getElementById('btn-bullet'),
    btnUndo: document.getElementById('btn-undo'),
    btnDictate: document.getElementById('btn-dictate'),
    btnDictateLabel: document.getElementById('btn-dictate-label'),
    iconMic: document.getElementById('icon-mic'),
    iconStop: document.getElementById('icon-stop'),
    btnDrive: document.getElementById('btn-drive'),
    btnShare: document.getElementById('btn-share'),
    btnCopy: document.getElementById('btn-copy'),
    btnClear: document.getElementById('btn-clear'),
    toast: document.getElementById('toast'),
    clearDialog: document.getElementById('clear-dialog'),
    clearGbnrCheckbox: document.getElementById('clear-gbnr-checkbox'),
    btnClearCancel: document.getElementById('btn-clear-cancel'),
    btnClearConfirm: document.getElementById('btn-clear-confirm'),
    settingsDialog: document.getElementById('settings-dialog'),
    settingsForm: document.getElementById('settings-form'),
    settingsNotice: document.getElementById('settings-notice'),
    settingsUrlInput: document.getElementById('settings-url-input'),
    settingsTokenInput: document.getElementById('settings-token-input'),
    btnToggleToken: document.getElementById('btn-toggle-token'),
    btnSettingsClose: document.getElementById('btn-settings-close'),
    btnSettingsSave: document.getElementById('btn-settings-save')
  };

  // Module runtime state
  const state = {
    isDictating: false,
    isRecognitionActive: false,
    status: SpeechRecognitionCtor ? 'ready' : 'unsupported',
    recognition: null,
    restartTimer: null,
    toastTimer: null,
    undoStack: [],
    processedFinalIndices: new Set(),
    lastCommittedNormalized: '',
    lastCommittedAt: 0,
    consecutiveNetworkErrors: 0,
    lastErrorCode: null,
    lastCursorPos: null,
    wakeLockSentinel: null,
    isSavingToDrive: false
  };

  // ---------------------------------------------------------------------------
  // Persistence (localStorage)
  // ---------------------------------------------------------------------------

  function saveToStorage() {
    const payload = {
      version: STORAGE_VERSION,
      gbnr: dom.gbnrInput.value,
      text: dom.noteTextarea.value,
      updatedAt: new Date().toISOString()
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {
      // Ignore quota or private-browsing storage errors gracefully
    }
  }

  function restoreFromStorage() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return;
      }
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.gbnr === 'string') {
          dom.gbnrInput.value = parsed.gbnr;
        }
        if (typeof parsed.text === 'string') {
          dom.noteTextarea.value = parsed.text;
        }
      }
    } catch (_) {
      // Ignore malformed or inaccessible localStorage
    }
  }

  function loadDriveSettings() {
    try {
      const raw = window.localStorage.getItem(DRIVE_SETTINGS_KEY);
      if (!raw) {
        return { webAppUrl: '', token: '' };
      }
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          webAppUrl: typeof parsed.webAppUrl === 'string' ? parsed.webAppUrl.trim() : '',
          token: typeof parsed.token === 'string' ? parsed.token.trim() : ''
        };
      }
    } catch (_) {
      // Ignore malformed or inaccessible localStorage
    }
    return { webAppUrl: '', token: '' };
  }

  function saveDriveSettings({ webAppUrl, token }) {
    const cleanUrl = (webAppUrl || '').trim();
    const cleanToken = (token || '').trim();
    try {
      if (!cleanUrl && !cleanToken) {
        window.localStorage.removeItem(DRIVE_SETTINGS_KEY);
        return;
      }
      window.localStorage.setItem(
        DRIVE_SETTINGS_KEY,
        JSON.stringify({
          version: STORAGE_VERSION,
          webAppUrl: cleanUrl,
          token: cleanToken,
          updatedAt: new Date().toISOString()
        })
      );
    } catch (_) {
      // Ignore quota or private-browsing storage errors gracefully
    }
  }

  // ---------------------------------------------------------------------------
  // UI helpers
  // ---------------------------------------------------------------------------

  function setStatus(statusKey) {
    state.status = statusKey;
    dom.statusBadge.className = `status-badge status-${statusKey}`;
    dom.statusText.textContent = STATUS_LABELS[statusKey] || STATUS_LABELS.ready;
  }

  function setInterimMessage(text, mode = 'live') {
    dom.interimText.classList.remove('is-placeholder', 'is-error');
    if (!text) {
      dom.interimText.textContent = state.isDictating
        ? 'Lytter etter tale…'
        : 'Direkte talevisning vises her…';
      dom.interimText.classList.add('is-placeholder');
      return;
    }

    dom.interimText.textContent = text;
    if (mode === 'placeholder') {
      dom.interimText.classList.add('is-placeholder');
    } else if (mode === 'error') {
      dom.interimText.classList.add('is-error');
    }
  }

  function updateWordCount() {
    const trimmed = dom.noteTextarea.value.trim();
    const count = trimmed ? trimmed.split(/\s+/).length : 0;
    dom.wordCount.textContent = `${count} ord`;
  }

  function updateUndoButton() {
    dom.btnUndo.disabled = state.undoStack.length === 0;
  }

  function updateDictateButton() {
    const unsupported = !SpeechRecognitionCtor;
    dom.btnDictate.disabled = unsupported;
    dom.btnDictate.setAttribute('aria-pressed', String(state.isDictating));

    if (state.isDictating) {
      dom.btnDictate.classList.remove('is-idle');
      dom.btnDictate.classList.add('is-recording');
      dom.btnDictateLabel.textContent = 'STOPP';
      dom.iconMic.setAttribute('hidden', '');
      dom.iconStop.removeAttribute('hidden');
    } else {
      dom.btnDictate.classList.remove('is-recording');
      dom.btnDictate.classList.add('is-idle');
      dom.btnDictateLabel.textContent = 'START DIKTERING';
      dom.iconMic.removeAttribute('hidden');
      dom.iconStop.setAttribute('hidden', '');
    }
  }

  function scrollTextareaToBottom() {
    dom.noteTextarea.scrollTop = dom.noteTextarea.scrollHeight;
  }

  function showToast(message, durationMs = 2400) {
    if (state.toastTimer) {
      window.clearTimeout(state.toastTimer);
    }
    dom.toast.textContent = message;
    dom.toast.hidden = false;
    state.toastTimer = window.setTimeout(() => {
      dom.toast.hidden = true;
      state.toastTimer = null;
    }, durationMs);
  }

  function triggerHaptic(pattern) {
    if (typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch (_) {
        // Ignore haptic failures on unsupported devices
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Text formatting & speech deduplication
  // ---------------------------------------------------------------------------

  function normalizeForDedup(text) {
    return text
      .toLocaleLowerCase('nb-NO')
      .replace(/\s+/g, ' ')
      .replace(/[.!?,;:]+$/g, '')
      .trim();
  }

  function shouldCapitalizeStart(existingText) {
    if (existingText.trim().length === 0) {
      return true;
    }
    if (/[.!?]\s*$/.test(existingText)) {
      return true;
    }
    if (/\n[ \t]*$/.test(existingText)) {
      return true;
    }
    if (/(?:^|\n)-\s*$/.test(existingText)) {
      return true;
    }
    return false;
  }

  function capitalizeFirstLetter(phrase) {
    return phrase.replace(/^(\s*)(\p{L})/u, (_, leading, firstChar) => {
      return `${leading}${firstChar.toLocaleUpperCase('nb-NO')}`;
    });
  }

  /**
   * Deduplicates an incoming final transcript against the most recently
   * committed speech chunk (handling Android Chrome re-emissions and restarts).
   * Returns the novel phrase to commit, or an empty string if duplicate.
   */
  function extractNovelPhrase(rawTranscript, nowMs = Date.now()) {
    const cleaned = rawTranscript.replace(/\s+/g, ' ').trim();
    if (!cleaned) {
      return '';
    }

    const normalized = normalizeForDedup(cleaned);
    if (!normalized) {
      return '';
    }

    const elapsed = nowMs - state.lastCommittedAt;

    if (
      state.lastCommittedNormalized &&
      normalized === state.lastCommittedNormalized &&
      elapsed < EXACT_DEDUP_WINDOW_MS
    ) {
      return '';
    }

    // Android Chrome occasionally re-emits an expanded final chunk whose prefix
    // duplicates the previous committed phrase. Extract only the new suffix.
    if (
      state.lastCommittedNormalized &&
      state.lastCommittedNormalized.length >= 6 &&
      elapsed < PREFIX_DEDUP_WINDOW_MS &&
      normalized.startsWith(`${state.lastCommittedNormalized} `)
    ) {
      const prevWordCount = state.lastCommittedNormalized.split(' ').length;
      const incomingWords = cleaned.split(' ');
      if (incomingWords.length > prevWordCount) {
        return incomingWords.slice(prevWordCount).join(' ').trim();
      }
      return '';
    }

    return cleaned;
  }

  /**
   * Commits a finalized speech phrase cleanly onto the live textarea value,
   * preserving any prior manual user edits and recording an undo step.
   */
  function commitSpeechPhrase(rawTranscript, nowMs = Date.now()) {
    const novelPhrase = extractNovelPhrase(rawTranscript, nowMs);
    if (!novelPhrase) {
      return false;
    }

    const currentText = dom.noteTextarea.value;
    let formattedPhrase = novelPhrase;

    if (shouldCapitalizeStart(currentText)) {
      formattedPhrase = capitalizeFirstLetter(formattedPhrase);
    }

    let separator = '';
    if (
      currentText.length > 0 &&
      !/\s$/.test(currentText) &&
      !/^[,.;:!?)]/.test(formattedPhrase)
    ) {
      separator = ' ';
    }

    const addedChunk = `${separator}${formattedPhrase}`;
    const nextText = `${currentText}${addedChunk}`;

    state.undoStack.push({
      prevText: currentText,
      afterText: nextText,
      addedChunk
    });
    if (state.undoStack.length > MAX_UNDO_STEPS) {
      state.undoStack.shift();
    }

    state.lastCommittedNormalized = normalizeForDedup(novelPhrase);
    state.lastCommittedAt = nowMs;
    state.lastCursorPos = null;

    dom.noteTextarea.value = nextText;
    updateWordCount();
    updateUndoButton();
    saveToStorage();
    scrollTextareaToBottom();
    return true;
  }

  function handleRecognitionResult(event) {
    const interimParts = [];
    const startIdx = typeof event.resultIndex === 'number' ? event.resultIndex : 0;

    for (let i = startIdx; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (!result || !result[0]) {
        continue;
      }

      const transcript = result[0].transcript || '';
      if (result.isFinal) {
        if (state.processedFinalIndices.has(i)) {
          continue;
        }
        state.processedFinalIndices.add(i);
        commitSpeechPhrase(transcript);
      } else {
        interimParts.push(transcript);
      }
    }

    const interim = interimParts.join(' ').replace(/\s+/g, ' ').trim();
    setInterimMessage(interim, interim ? 'live' : 'placeholder');
  }

  // ---------------------------------------------------------------------------
  // Screen Wake Lock
  // ---------------------------------------------------------------------------

  async function acquireWakeLock() {
    if (!('wakeLock' in navigator) || state.wakeLockSentinel) {
      return;
    }
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      state.wakeLockSentinel = sentinel;
      sentinel.addEventListener('release', () => {
        if (state.wakeLockSentinel === sentinel) {
          state.wakeLockSentinel = null;
        }
      });
    } catch (_) {
      // Non-fatal: system policy or low battery can decline Wake Lock
    }
  }

  async function releaseWakeLock() {
    const sentinel = state.wakeLockSentinel;
    state.wakeLockSentinel = null;
    if (sentinel) {
      try {
        await sentinel.release();
      } catch (_) {
        // Ignore already-released sentinel errors
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Speech Recognition lifecycle (Android Chrome resilient)
  // ---------------------------------------------------------------------------

  function clearRestartTimer() {
    if (state.restartTimer) {
      window.clearTimeout(state.restartTimer);
      state.restartTimer = null;
    }
  }

  function createRecognitionInstance() {
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'nb-NO';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      state.isRecognitionActive = true;
      state.processedFinalIndices.clear();
      state.consecutiveNetworkErrors = 0;
      state.lastErrorCode = null;
      if (state.isDictating) {
        setStatus('listening');
        setInterimMessage('', 'placeholder');
      }
    };

    recognition.onresult = (event) => {
      state.consecutiveNetworkErrors = 0;
      if (state.status !== 'listening' && state.isDictating) {
        setStatus('listening');
      }
      handleRecognitionResult(event);
    };

    recognition.onerror = (event) => {
      const code = event && event.error ? event.error : 'unknown';
      state.lastErrorCode = code;

      if (code === 'not-allowed' || code === 'service-not-allowed') {
        state.isDictating = false;
        clearRestartTimer();
        releaseWakeLock();
        updateDictateButton();
        setStatus('error');
        setInterimMessage(
          'Mikrofontilgang avslått. Tillat mikrofon i nettleseren.',
          'error'
        );
        return;
      }

      if (code === 'audio-capture') {
        state.isDictating = false;
        clearRestartTimer();
        releaseWakeLock();
        updateDictateButton();
        setStatus('error');
        setInterimMessage(
          'Fant ingen mikrofon. Sjekk enhetsinnstillingene.',
          'error'
        );
        return;
      }

      if (code === 'no-speech') {
        if (state.isDictating) {
          setInterimMessage('Ingen tale hørt – lytter fortsatt…', 'placeholder');
        }
        return;
      }

      if (code === 'network') {
        state.consecutiveNetworkErrors += 1;
        setStatus('error');
        if (state.consecutiveNetworkErrors >= MAX_NETWORK_RETRIES) {
          state.isDictating = false;
          clearRestartTimer();
          releaseWakeLock();
          updateDictateButton();
          setInterimMessage(
            'Nettverksfeil. Sjekk mobildekning og prøv igjen.',
            'error'
          );
        } else {
          setInterimMessage('Nettverksfeil – prøver å koble til igjen…', 'error');
        }
        return;
      }

      if (code === 'aborted') {
        // Expected when stopping manually or restarting on Android Chrome
        return;
      }

      setStatus('error');
      setInterimMessage('Uventet feil i talegjenkjenning. Prøver igjen…', 'error');
    };

    recognition.onend = () => {
      state.isRecognitionActive = false;

      if (!state.isDictating) {
        if (state.status !== 'error' && state.status !== 'unsupported') {
          setStatus('ready');
          setInterimMessage('', 'placeholder');
        }
        return;
      }

      // Clear stale interim preview before auto-restarting
      if (state.lastErrorCode !== 'network' && state.lastErrorCode !== 'no-speech') {
        setInterimMessage('', 'placeholder');
      }

      const delay =
        state.lastErrorCode === 'network' ? NETWORK_RETRY_DELAY_MS : RESTART_DELAY_MS;

      clearRestartTimer();
      state.restartTimer = window.setTimeout(() => {
        state.restartTimer = null;
        if (state.isDictating && !state.isRecognitionActive) {
          startRecognitionSession();
        }
      }, delay);
    };

    return recognition;
  }

  function startRecognitionSession() {
    if (!SpeechRecognitionCtor || state.isRecognitionActive) {
      return;
    }

    try {
      state.recognition = createRecognitionInstance();
      state.processedFinalIndices.clear();
      state.recognition.start();
    } catch (_) {
      // Retry once shortly if Chrome is still tearing down the prior session
      if (state.isDictating) {
        clearRestartTimer();
        state.restartTimer = window.setTimeout(() => {
          state.restartTimer = null;
          if (state.isDictating && !state.isRecognitionActive) {
            try {
              state.recognition = createRecognitionInstance();
              state.recognition.start();
            } catch (err) {
              state.isDictating = false;
              releaseWakeLock();
              updateDictateButton();
              setStatus('error');
              setInterimMessage(
                'Kunne ikke starte talegjenkjenning. Prøv igjen.',
                'error'
              );
            }
          }
        }, RESTART_DELAY_MS);
      }
    }
  }

  function startDictation() {
    if (!SpeechRecognitionCtor) {
      setStatus('unsupported');
      showToast('Talegjenkjenning støttes ikke i denne nettleseren.');
      return;
    }

    if (state.isDictating) {
      return;
    }

    state.isDictating = true;
    state.consecutiveNetworkErrors = 0;
    state.lastErrorCode = null;
    clearRestartTimer();
    updateDictateButton();
    setStatus('listening');
    setInterimMessage('', 'placeholder');
    triggerHaptic(40);
    acquireWakeLock();
    startRecognitionSession();
  }

  function stopDictation() {
    if (!state.isDictating) {
      return;
    }

    state.isDictating = false;
    state.lastErrorCode = null;
    clearRestartTimer();
    updateDictateButton();
    setStatus('ready');
    setInterimMessage('', 'placeholder');
    triggerHaptic([30, 40, 30]);
    releaseWakeLock();

    if (state.recognition) {
      try {
        state.recognition.stop();
      } catch (_) {
        // Ignore if recognition already stopped
      }
    }
  }

  function toggleDictation() {
    if (state.isDictating) {
      stopDictation();
    } else {
      startDictation();
    }
  }

  // ---------------------------------------------------------------------------
  // Quick actions (without opening software keyboard)
  // ---------------------------------------------------------------------------

  function insertParagraph() {
    const value = dom.noteTextarea.value;
    const hasMidCursor =
      state.lastCursorPos !== null &&
      state.lastCursorPos > 0 &&
      state.lastCursorPos < value.length;

    if (hasMidCursor) {
      const before = value.slice(0, state.lastCursorPos).replace(/[ \t]+$/, '');
      const after = value.slice(state.lastCursorPos).replace(/^[ \t]+/, '');
      const nextValue = `${before}\n\n${after}`;
      dom.noteTextarea.value = nextValue;
      state.lastCursorPos = before.length + 2;
    } else {
      if (value.trim().length === 0) {
        return;
      }
      if (value.endsWith('\n\n')) {
        scrollTextareaToBottom();
        return;
      }
      const trimmedRight = value.replace(/[ \t]+$/, '');
      const suffix = trimmedRight.endsWith('\n') ? '\n' : '\n\n';
      dom.noteTextarea.value = `${trimmedRight}${suffix}`;
      state.lastCursorPos = null;
      scrollTextareaToBottom();
    }

    updateWordCount();
    saveToStorage();
  }

  function insertBullet() {
    const value = dom.noteTextarea.value;
    const hasMidCursor =
      state.lastCursorPos !== null &&
      state.lastCursorPos >= 0 &&
      state.lastCursorPos < value.length;

    if (hasMidCursor) {
      const before = value.slice(0, state.lastCursorPos);
      const after = value.slice(state.lastCursorPos);
      const needsNewline = before.length > 0 && !before.endsWith('\n');
      const insertion = needsNewline ? '\n- ' : '- ';
      dom.noteTextarea.value = `${before}${insertion}${after}`;
      state.lastCursorPos = before.length + insertion.length;
    } else {
      if (value.length === 0) {
        dom.noteTextarea.value = '- ';
      } else if (value.endsWith('\n')) {
        dom.noteTextarea.value = `${value}- `;
      } else {
        const trimmedRight = value.replace(/[ \t]+$/, '');
        dom.noteTextarea.value = `${trimmedRight}\n- `;
      }
      state.lastCursorPos = null;
      scrollTextareaToBottom();
    }

    updateWordCount();
    saveToStorage();
  }

  function undoLastSpeechPhrase() {
    if (state.undoStack.length === 0) {
      return;
    }

    const entry = state.undoStack.pop();
    const currentValue = dom.noteTextarea.value;

    if (currentValue === entry.afterText) {
      dom.noteTextarea.value = entry.prevText;
    } else if (currentValue.endsWith(entry.addedChunk)) {
      dom.noteTextarea.value = currentValue.slice(0, -entry.addedChunk.length);
    } else {
      dom.noteTextarea.value = entry.prevText;
    }

    state.lastCommittedNormalized = '';
    state.lastCommittedAt = 0;
    state.lastCursorPos = null;

    updateWordCount();
    updateUndoButton();
    saveToStorage();
    showToast('Siste frase angret');
  }

  // ---------------------------------------------------------------------------
  // Export, Share & Clipboard
  // ---------------------------------------------------------------------------

  function getLocalIsoDate() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function formatExport() {
    const gbnr = dom.gbnrInput.value.trim();
    const body = dom.noteTextarea.value.trim();
    const dateStr = getLocalIsoDate();

    const title = gbnr
      ? `Feltnotat ${gbnr} – ${dateStr}`
      : `Feltnotat – ${dateStr}`;

    let text = '';
    if (gbnr && body) {
      text = `Gbnr: ${gbnr}\n\n${body}`;
    } else if (gbnr) {
      text = `Gbnr: ${gbnr}`;
    } else {
      text = body;
    }

    return { title, text };
  }

  async function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }

    // Legacy fallback for non-secure or older contexts
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.appendChild(helper);
    helper.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } finally {
      document.body.removeChild(helper);
    }
    return copied;
  }

  async function handleCopy() {
    const { text } = formatExport();
    if (!text) {
      showToast('Ingenting å kopiere enda');
      return;
    }

    try {
      await copyTextToClipboard(text);
      showToast('Kopiert!');
    } catch (_) {
      showToast('Kunne ikke kopiere til utklippstavle');
    }
  }

  async function handleShare() {
    const { title, text } = formatExport();
    if (!text) {
      showToast('Ingenting å dele enda');
      return;
    }

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') {
          // User closed the native share sheet intentionally
          return;
        }
        // Fall through to clipboard fallback on unsupported/blocked share
      }
    }

    try {
      await copyTextToClipboard(text);
      showToast('Deling ikke støttet her – kopiert til utklippstavle', 3200);
    } catch (_) {
      showToast('Deling ikke støttet her');
    }
  }

  // ---------------------------------------------------------------------------
  // Google Drive export (Apps Script Web App) & Settings modal
  // ---------------------------------------------------------------------------

  function setSettingsNotice(message) {
    if (message) {
      dom.settingsNotice.textContent = message;
      dom.settingsNotice.hidden = false;
    } else {
      dom.settingsNotice.textContent = '';
      dom.settingsNotice.hidden = true;
    }
  }

  function resetTokenVisibility() {
    dom.settingsTokenInput.type = 'password';
    dom.btnToggleToken.textContent = 'Vis';
    dom.btnToggleToken.setAttribute('aria-label', 'Vis nøkkel');
    dom.btnToggleToken.setAttribute('aria-pressed', 'false');
  }

  function toggleTokenVisibility() {
    const isHidden = dom.settingsTokenInput.type === 'password';
    dom.settingsTokenInput.type = isHidden ? 'text' : 'password';
    dom.btnToggleToken.textContent = isHidden ? 'Skjul' : 'Vis';
    dom.btnToggleToken.setAttribute('aria-label', isHidden ? 'Skjul nøkkel' : 'Vis nøkkel');
    dom.btnToggleToken.setAttribute('aria-pressed', String(isHidden));
  }

  function openSettingsDialog(noticeMessage = '') {
    const { webAppUrl, token } = loadDriveSettings();
    dom.settingsUrlInput.value = webAppUrl;
    dom.settingsTokenInput.value = token;
    resetTokenVisibility();
    setSettingsNotice(noticeMessage);

    if (typeof dom.settingsDialog.showModal === 'function') {
      if (!dom.settingsDialog.open) {
        dom.settingsDialog.showModal();
      }
    } else {
      dom.settingsDialog.setAttribute('open', '');
    }
  }

  function closeSettingsDialog() {
    setSettingsNotice('');
    resetTokenVisibility();
    if (dom.settingsDialog.open) {
      dom.settingsDialog.close();
    } else {
      dom.settingsDialog.removeAttribute('open');
    }
  }

  function handleSaveSettings(event) {
    event.preventDefault();
    const webAppUrl = dom.settingsUrlInput.value.trim();
    const token = dom.settingsTokenInput.value.trim();

    if (webAppUrl && !/^https:\/\/.+/i.test(webAppUrl)) {
      setSettingsNotice('Apps Script-lenken må starte med https://');
      dom.settingsUrlInput.focus();
      return;
    }

    saveDriveSettings({ webAppUrl, token });
    closeSettingsDialog();
    showToast(webAppUrl ? 'Innstillinger lagret' : 'Disk-innstillinger fjernet');
  }

  async function handleDriveSave() {
    if (state.isSavingToDrive) {
      return;
    }

    const { webAppUrl, token } = loadDriveSettings();
    if (!webAppUrl) {
      openSettingsDialog('Legg inn Apps Script-lenke først');
      showToast('Legg inn Apps Script-lenke først');
      return;
    }

    const text = dom.noteTextarea.value.trim();
    if (!text) {
      showToast('Ingenting å lagre ennå');
      return;
    }

    const gbnr = dom.gbnrInput.value.trim();
    state.isSavingToDrive = true;
    dom.btnDrive.disabled = true;
    dom.btnDrive.textContent = 'Lagrer…';
    dom.btnDrive.setAttribute('aria-busy', 'true');

    try {
      const response = await fetch(webAppUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token, gbnr, text })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      let data;
      try {
        data = await response.json();
      } catch (_) {
        throw new Error('Ugyldig svar fra Apps Script');
      }

      if (data && data.ok === true) {
        triggerHaptic(30);
        const filename = data.filename || data.fileName || data.name || 'feltnotat.txt';
        showToast(`Lagret i jobb/diktator: ${filename}`, 3600);
      } else {
        const message = (data && (data.error || data.message)) || 'Ukjent feil';
        showToast(`Kunne ikke lagre til Disk: ${message}`, 4000);
      }
    } catch (err) {
      const reason = err && err.message ? err.message : 'Nettverksfeil';
      showToast(`Kunne ikke lagre til Disk: ${reason}`, 4000);
    } finally {
      state.isSavingToDrive = false;
      dom.btnDrive.disabled = false;
      dom.btnDrive.textContent = 'Til Disk';
      dom.btnDrive.removeAttribute('aria-busy');
    }
  }

  // ---------------------------------------------------------------------------
  // Clear confirmation dialog
  // ---------------------------------------------------------------------------

  function openClearDialog() {
    if (!dom.noteTextarea.value.trim() && !dom.gbnrInput.value.trim()) {
      showToast('Notatet er allerede tomt');
      return;
    }

    dom.clearGbnrCheckbox.checked = false;
    if (typeof dom.clearDialog.showModal === 'function') {
      dom.clearDialog.showModal();
    } else if (window.confirm('Vil du tømme hele notatet?')) {
      confirmClearNote();
    }
  }

  function confirmClearNote() {
    dom.noteTextarea.value = '';
    if (dom.clearGbnrCheckbox.checked) {
      dom.gbnrInput.value = '';
    }
    state.undoStack = [];
    state.lastCommittedNormalized = '';
    state.lastCommittedAt = 0;
    state.lastCursorPos = null;
    updateWordCount();
    updateUndoButton();
    saveToStorage();
    if (dom.clearDialog.open) {
      dom.clearDialog.close();
    }
    showToast('Notatet ble tømt');
  }

  // ---------------------------------------------------------------------------
  // Service Worker registration
  // ---------------------------------------------------------------------------

  function registerServiceWorker() {
    if (
      'serviceWorker' in navigator &&
      (window.location.protocol === 'https:' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1')
    ) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
          // Non-fatal if SW registration fails in restricted environments
        });
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Event bindings & initialization
  // ---------------------------------------------------------------------------

  function trackManualCursor() {
    const pos = dom.noteTextarea.selectionStart;
    if (typeof pos === 'number' && pos < dom.noteTextarea.value.length) {
      state.lastCursorPos = pos;
    } else {
      state.lastCursorPos = null;
    }
  }

  function bindEvents() {
    dom.gbnrInput.addEventListener('input', saveToStorage);

    dom.noteTextarea.addEventListener('input', () => {
      // Clear speech undo stack if manual editing diverged from the last commit
      const latestUndo = state.undoStack[state.undoStack.length - 1];
      if (latestUndo && dom.noteTextarea.value !== latestUndo.afterText) {
        state.undoStack = [];
        updateUndoButton();
      }
      trackManualCursor();
      updateWordCount();
      saveToStorage();
    });

    dom.noteTextarea.addEventListener('click', trackManualCursor);
    dom.noteTextarea.addEventListener('keyup', trackManualCursor);

    dom.btnParagraph.addEventListener('click', insertParagraph);
    dom.btnBullet.addEventListener('click', insertBullet);
    dom.btnUndo.addEventListener('click', undoLastSpeechPhrase);
    dom.btnDictate.addEventListener('click', toggleDictation);
    dom.btnDrive.addEventListener('click', handleDriveSave);
    dom.btnShare.addEventListener('click', handleShare);
    dom.btnCopy.addEventListener('click', handleCopy);
    dom.btnClear.addEventListener('click', openClearDialog);
    dom.btnSettings.addEventListener('click', () => openSettingsDialog());

    dom.btnToggleToken.addEventListener('click', toggleTokenVisibility);
    dom.settingsForm.addEventListener('submit', handleSaveSettings);
    dom.btnSettingsClose.addEventListener('click', closeSettingsDialog);
    dom.settingsDialog.addEventListener('click', (event) => {
      if (event.target === dom.settingsDialog) {
        closeSettingsDialog();
      }
    });
    dom.settingsDialog.addEventListener('cancel', () => {
      setSettingsNotice('');
      resetTokenVisibility();
    });

    dom.btnClearCancel.addEventListener('click', () => {
      if (dom.clearDialog.open) {
        dom.clearDialog.close();
      }
    });
    dom.btnClearConfirm.addEventListener('click', confirmClearNote);

    dom.clearDialog.addEventListener('click', (event) => {
      if (event.target === dom.clearDialog) {
        dom.clearDialog.close();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state.isDictating) {
        acquireWakeLock();
      }
    });
  }

  function init() {
    restoreFromStorage();
    updateWordCount();
    updateUndoButton();
    updateDictateButton();

    if (!SpeechRecognitionCtor) {
      setStatus('unsupported');
      setInterimMessage(
        'Talegjenkjenning støttes ikke i denne nettleseren. Bruk Chrome på Android.',
        'error'
      );
    } else {
      setStatus('ready');
      setInterimMessage('', 'placeholder');
    }

    bindEvents();
    registerServiceWorker();
  }

  // Expose controlled test/diagnostics interface
  window.DiktatorApp = Object.freeze({
    commitSpeechPhrase,
    handleRecognitionResult,
    formatExport,
    getState: () => ({
      isDictating: state.isDictating,
      isSavingToDrive: state.isSavingToDrive,
      hasDriveUrl: Boolean(loadDriveSettings().webAppUrl),
      status: state.status,
      undoCount: state.undoStack.length
    })
  });

  init();
})();
