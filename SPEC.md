# Diktator v1.3 – Technical & UX Specification

## 1. Overview
**Diktator** is a zero-dependency, offline-capable Progressive Web App (PWA) for Android Chrome tailored to field land surveying in Norway. It captures Norwegian speech (`nb-NO`) using the browser Web Speech API, maintains an editable draft persisted locally in `localStorage`, provides gentle synthesized "plopp" audio and haptic feedback, and exports plain text manually via Android's native Web Share API (e.g., Google Keep for notes without personal data, or Teams/OneDrive for notes containing personal names) and clipboard copy.

### Constraints
- **Zero Build Pipeline:** Vanilla HTML5, CSS3, and ES6+ JavaScript (`index.html`, `styles.css`, `app.js`, `manifest.webmanifest`, `sw.js`, `icon.svg`).
- **GitHub Pages Compatible:** All asset, manifest, and service worker paths use relative `./` references so the app functions at both domain root and repository subpath URLs over HTTPS.
- **100% Client-Side (No External Integrations):** No Google Apps Script, no Google Drive upload, no Settings modal, and no external API calls. All draft notes and sound preferences stay exclusively in browser `localStorage`.
- **Language Policy:** Code, comments, and `SPEC.md` are written in English. All user-facing UI labels, status strings, dialogs, toasts, and `CHANGELOG.md` are written in Norwegian (bokmål).

---

## 2. Visual System – Tactile Nordic Field Instrument
Inspired by Dieter Rams / Braun industrial clarity and a Scandinavian analog field notebook, using a calm, warm light-sand daylight palette with refined hairlines, soft layered shadows, and outdoor WCAG AA/AAA legibility:

| Role | CSS Custom Properties |
| :--- | :--- |
| **Warm Light-Sand Canvas** | `--bg-sand: #F2ECE1`, `--bg-sand-deep: #EAE2D3`, subtle vertical linen gradient `#F5F0E6 → #EFE8DB` |
| **Paper & Instrument Surfaces** | `--surface-paper: #FBF8F3`, `--surface-instrument: #EAE3D5`, `--surface-key: #F6F1E7`, `--surface-key-active: #E6DEC9` |
| **Charcoal Ink** | `--ink-primary: #24211D`, `--ink-secondary: #4D473E`, `--ink-muted: #6C655A`, `--ink-subtle: #8A8173`, `--ink-on-accent: #FAF7F1` |
| **Muted Nordic Accents** | Spruce `--spruce: #2F5D4A` (`--spruce-hi: #396D58`, `--spruce-bevel: #1D3B2F`), Terracotta `--terracotta: #A84234` (`--terracotta-hi: #B94E3F`, `--terracotta-bevel: #74291F`), Fjord `--fjord: #355C76` (`--fjord-hi: #3F6B88`, `--fjord-bevel: #1F394B`) |

- `manifest.webmanifest` `background_color`, `theme_color`, and `<meta name="theme-color">` are synchronized to `#F2ECE1`.
- `icon.svg` features a Nordic spruce chassis gradient (`#396D58 → #28503F`), inset warm-sand bevel, Braun-inspired terracotta indicator dot, and minimalist microphone capsule.

---

## 3. Layout & Ergonomics (Mobile-First, `100dvh`)
Designed for single-handed outdoor use in bright sunlight on Android phones (reference viewport `390×844`):

1. **Top Instrument Bar (`.top-bar`, recessed anodized-linen bar):**
   - Integrated `Gbnr` register input with monospace `GBNR` prefix label and tabular-numeric input (`placeholder="9/7"`, `aria-label="Gbnr (f.eks. 9/7)"`).
   - Minimalist live status pill with glowing colored LED dot (`"Klar"`, `"Lytter…"`, `"Feil"`, `"Ikke støttet"`), tabular monospace word count (`"<N> ord"`), and a discreet speaker mute/unmute icon button (`#btn-sound-toggle`, `"Lyd på"` / `"Lyd av"`).
2. **Paper Writing Sheet & Paired Quick-Action Pills (`.sheet-deck`):**
   - Elevated warm archival paper card (`#FBF8F3`) with generous padding (`18px`), calm readable sans-serif (`18.5px`, `line-height: 1.56`), internal scrolling, and auto-scroll on speech append.
   - Stable-height bottom **interim preview strip** that remains unobtrusive when idle and smoothly transitions to a warm terracotta tint with pulsing indicator dot while listening, eliminating layout shift.
   - Tactile pill key row (`"+ Avsnitt"`, `"+ Punkt"`, `"Angre"` with minimalist SVG glyphs, `40px` height) paired directly with the writing sheet; none of these keys focus the `<textarea>`, preventing Android's software keyboard from popping up during dictation.
3. **Bottom Thumb Zone (`.thumb-zone`, pinned with `env(safe-area-inset-bottom)`):**
   - Sculptural, hardware-inspired primary dictation switch (`min-height: 92px`) with subtle vertical lighting, bottom bevel, and tactile press-down `:active` travel:
     - Idle: deep Nordic spruce (`#2F5D4A`), circular mic badge, `"START DIKTERING"`.
     - Active: muted Nordic terracotta (`#A84234`), rounded square stop glyph, `"STOPP"`, calm breathing glow, and a subtle 3-bar animated voice activity indicator.
   - Clean 3-button bottom action row (`repeat(3, minmax(0, 1fr))`, `min-height: 52px`) with crisp SVG icons and Norwegian labels:
     - `"Del"` (muted fjord blue `#355C76`): Web Share API (`navigator.share({ title, text })`) with clipboard fallback.
     - `"Kopier"` (warm linen keycap): Copies formatted note to clipboard with `"Kopiert!"` toast.
     - `"Tøm"` (warm paper with muted terracotta border/icon): Opens an accessible confirmation `<dialog>` (`"Vil du tømme hele notatet?"`) before clearing text and undo history, with an optional checkbox to also clear `Gbnr`.
4. **Privacy Hint (ultra-subtle collapsible footer):**
   - Discreet `<details>` reminder at the bottom for manual sharing: notes without personal names can be shared to Google Keep, while notes containing personal names should be shared to Teams or OneDrive.

---

## 4. Audio & Tactile Feedback (`SoundFX`)
A zero-dependency Web Audio API synthesizer (`SoundFX` in `app.js`) initializes `AudioContext` lazily on the first user gesture and shapes soft sine sweeps through a gentle `1100 Hz` low-pass filter with smooth linear attack and exponential decay:

| Event | Pitch Sweep | Duration (Sweep / Total) | Peak Gain | Haptic (`navigator.vibrate`) |
| :--- | :--- | :--- | :--- | :--- |
| **Start dictation** | `190 Hz → 330 Hz` (upward plopp) | `55ms` / `95ms` | `0.07` | `35ms` |
| **Stop dictation** | `290 Hz → 165 Hz` (downward plopp) | `65ms` / `105ms` | `0.06` | `[25, 35, 25]ms` |
| **Utility / Action taps** (`+ Avsnitt`, `+ Punkt`, `Angre`, `Kopier`, `Del`, unmute) | `240 Hz → 180 Hz` (muffled micro-plopp) | `28ms` / `48ms` | `0.035` | `10–15ms` |

- Controlled by the top-bar speaker button (`"Lyd på"` / `"Lyd av"`) and persisted in `localStorage` under `diktator_v1_sound_enabled` (default enabled).

---

## 5. State Management
All runtime state lives in a single module-scoped state object inside `app.js`:

| Field | Type | Description |
| :--- | :--- | :--- |
| `isDictating` | `boolean` | User intent flag. Remains `true` across automatic recognition restarts until the user taps `"STOPP"` or a fatal error occurs. |
| `isRecognitionActive` | `boolean` | Tracks whether a `SpeechRecognition` instance is currently running between `onstart` and `onend`. |
| `status` | `'ready' \| 'listening' \| 'error' \| 'unsupported'` | Drives the top status badge LED and Norwegian label. |
| `undoStack` | `Array<{ prevText: string, afterText: string, addedChunk: string }>` | Stack of committed speech phrases (capped at 25). Popped one step per `"Angre"` press. |
| `processedFinalIndices` | `Set<number>` | Tracks finalized `event.results` indices already committed in the active recognition session. |
| `lastCommittedNormalized` | `string` | Normalized form of the most recently committed phrase for cross-restart deduplication. |
| `lastCommittedAt` | `number` | Timestamp (`Date.now()`) of the last committed phrase. |
| `consecutiveNetworkErrors` | `number` | Counts consecutive `network` errors to cap automatic retries cleanly. |
| `lastCursorPos` | `number \| null` | Tracks an explicit mid-text caret position so `"+ Avsnitt"` and `"+ Punkt"` can insert at the cursor if positioned, or at the end otherwise, without opening the keyboard. |
| `wakeLockSentinel` | `WakeLockSentinel \| null` | Active screen Wake Lock handle while dictating. |

---

## 6. Android Chrome Web Speech API Handling

### Configuration
- Uses `window.SpeechRecognition || window.webkitSpeechRecognition`.
- Configured with `lang = 'nb-NO'`, `continuous = true`, `interimResults = true`, `maxAlternatives = 1`.

### Deduplication Strategy
Android Chrome frequently re-emits finalized results with overlapping `resultIndex` values or repeats the final phrase across auto-restarts. Diktator prevents duplicate insertion via three layers:
1. **Per-session index tracking:** `processedFinalIndices` records each `i >= event.resultIndex` where `result.isFinal === true`, skipping any index already committed in the current session.
2. **Temporal exact-match guard:** Normalizes each final phrase (lowercase, collapsed whitespace, trimmed trailing punctuation). If it matches `lastCommittedNormalized` within `3500ms`, the duplicate chunk is ignored.
3. **Cumulative prefix guard:** If Android Chrome re-emits an expanded final chunk starting with `lastCommittedNormalized + ' '` within `3000ms` (for phrases of length >= 6), only the novel suffix is committed.

### Text Merging & Manual Edit Preservation
- Every speech commit reads live `textarea.value` rather than a cached string, preserving all manual user edits made between bursts.
- Spacing avoids double spaces when text already ends with whitespace or when the phrase begins with punctuation.
- Capitalization uppercases the first letter (`toLocaleUpperCase('nb-NO')`) at document start, after sentence-ending punctuation (`[.!?]`), after newlines, or immediately after a bullet prefix (`"- "`).

### Auto-Restart & Error Handling
- On `onend`, interim text is cleared. If `isDictating === true`, recognition restarts after a `200ms` delay (`600ms` after a transient `network` error).
- Error handling:
  - `not-allowed` / `service-not-allowed`: Stops dictation, releases Wake Lock, sets status `"Feil"`, and displays `"Mikrofontilgang avslått. Tillat mikrofon i nettleseren."`.
  - `audio-capture`: Stops dictation, releases Wake Lock, sets status `"Feil"`, and displays `"Fant ingen mikrofon. Sjekk enhetsinnstillingene."`.
  - `no-speech`: Treated as non-fatal; keeps `isDictating = true`, shows `"Ingen tale hørt – lytter fortsatt…"` in the preview strip, and restarts on `onend`.
  - `network`: Retries up to 3 consecutive times with `600ms` delay while showing `"Nettverksfeil – prøver å koble til igjen…"`. After 3 consecutive failures, stops gracefully with `"Nettverksfeil. Sjekk mobildekning og prøv igjen."`.
  - `aborted`: Treated as transient when `isDictating === true`; silently ignored when stopping intentionally.

---

## 7. Screen Wake Lock
- When dictation starts, `navigator.wakeLock.request('screen')` is requested (feature-detected and wrapped in `try/catch`).
- A `release` listener clears `wakeLockSentinel` when the OS releases the lock (e.g., tab switch).
- A `document` `visibilitychange` listener automatically re-acquires the Wake Lock whenever `document.visibilityState === 'visible'` and `state.isDictating === true`.
- Stopping dictation releases the Wake Lock immediately.

---

## 8. `localStorage` Schema

### Draft State (`diktator_v1_state`)
```json
{
  "version": 1,
  "gbnr": "9/7",
  "text": "Grensemerke funnet ved bekk.\n\n- Bolten står fast i fjell",
  "updatedAt": "2026-12-24T00:15:00.000Z"
}
```

### Sound Preference (`diktator_v1_sound_enabled`)
- Stored as `'true'` or `'false'`; defaults to enabled (`true`) when absent.

- All `localStorage` reads/writes are wrapped in `try/catch` so restricted browsing modes never throw unhandled exceptions.
- On startup, `init()` safely calls `localStorage.removeItem('diktator_v1_drive_settings')` inside a `try/catch` to purge any legacy Google Drive settings stored by v1.1 without touching `diktator_v1_state`.

---

## 9. Share & Clipboard Format (`"Del"` / `"Kopier"`)
Both `"Del"` and `"Kopier"` generate the same plain-text payload:

- **Share `title`:**
  - With `Gbnr`: `"Feltnotat <gbnr> – YYYY-MM-DD"` (local date)
  - Without `Gbnr`: `"Feltnotat – YYYY-MM-DD"`
- **Share / Clipboard `text`:**
  - With `Gbnr` and note body:
    ```text
    Gbnr: <gbnr>

    <trimmed note text>
    ```
  - With `Gbnr` only: `"Gbnr: <gbnr>"`
  - Without `Gbnr`: `"<trimmed note text>"`
- **Fallback Behavior:**
  - If `navigator.share` is available, `navigator.share({ title, text })` is invoked. User cancellation (`AbortError`) exits silently.
  - If `navigator.share` is unavailable, the formatted text is copied to the clipboard and the toast `"Deling ikke støttet her – kopiert til utklippstavle"` is displayed.

---

## 10. Offline PWA Architecture
- `manifest.webmanifest`: Declares standalone portrait PWA with `./` `start_url` and `scope`, `#F2ECE1` background/theme color, and `./icon.svg`.
- `sw.js`: Pre-caches `./`, `./index.html`, `./styles.css`, `./app.js`, `./manifest.webmanifest`, and `./icon.svg` under `diktator-shell-v1.3.0`. Calls `self.skipWaiting()` during `install` and deletes older caches plus calls `self.clients.claim()` during `activate`.
- **Network-First Strategy:** Same-origin `GET` requests attempt `fetch(event.request)` first, updating `diktator-shell-v1.3.0` on valid `200` responses so mobile PWAs pick up updates reliably when online. When offline or on network failure, requests fall back to `caches.match(event.request)` (or `./index.html` for navigation requests). Cross-origin and non-`GET` requests bypass the Service Worker.
