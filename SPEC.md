# Diktator v1.0 – Technical & UX Specification

## 1. Overview
**Diktator** is a zero-dependency, offline-capable Progressive Web App (PWA) for Android Chrome tailored to field land surveying in Norway. It captures Norwegian speech (`nb-NO`) using the browser Web Speech API, maintains an editable draft persisted locally in `localStorage`, and exports formatted plain text via Android's Web Share API (primarily to Google Keep, or Teams/OneDrive for notes containing personal data) or the clipboard.

### Constraints
- **Zero Build Pipeline:** Vanilla HTML5, CSS3, and ES6+ JavaScript (`index.html`, `styles.css`, `app.js`, `manifest.webmanifest`, `sw.js`, `icon.svg`).
- **GitHub Pages Compatible:** All asset, manifest, and service worker paths use relative `./` references so the app functions at both domain root and repository subpath URLs over HTTPS.
- **No Backend or API Keys:** All note storage stays local on the device. External transfer uses only `navigator.share()` and `navigator.clipboard.writeText()`.
- **Language Policy:** Code, comments, and `SPEC.md` are written in English. All user-facing UI labels, status strings, dialogs, toasts, and `CHANGELOG.md` are written in Norwegian (bokmål).

---

## 2. Layout & Ergonomics (Mobile-First, `100dvh`)
Designed for single-handed outdoor use in bright sunlight on Android phones (reference viewport `390×844`):

1. **Top Bar (compact single row):**
   - Optional `Gbnr` input (`placeholder="Gbnr (f.eks. 9/7)"`) for cadastral parcel reference.
   - Live status badge with colored indicator dot (`"Klar"`, `"Lytter…"`, `"Feil"`, `"Ikke støttet"`) and live word counter (`"<N> ord"`).
2. **Main Text Card (`flex: 1`, ~55–60% viewport height):**
   - High-contrast editable `<textarea>` (`19px` font size, `1.5` line height, internal scrolling, auto-scroll to bottom on speech append, placeholder `"Trykk på START DIKTERING for å begynne…"`).
   - Docked **interim preview strip** at the bottom of the card showing uncommitted live speech (`interimResults`) in muted italic text, strictly separated from committed text.
3. **Quick-Action Utility Row (3 equal buttons, ~44px height):**
   - `"+ Avsnitt"`: Inserts a paragraph break (`\n\n`) without focusing the `<textarea>` (preventing Android's software keyboard from opening).
   - `"+ Punkt"`: Starts a new bullet line (`"- "`) without opening the software keyboard.
   - `"Angre siste"`: Removes only the most recently committed speech phrase; disabled when no speech undo entry exists.
4. **Bottom Thumb Zone (pinned with `env(safe-area-inset-bottom)`):**
   - Full-width primary toggle button (`min-height: 92px`):
     - Idle: high-contrast green, `"START DIKTERING"`, microphone SVG icon.
     - Active: high-contrast red with subtle pulsing border animation, `"STOPP"`, stop SVG icon.
     - Haptic feedback via `navigator.vibrate(40)` on start and `navigator.vibrate([30, 40, 30])` on stop when supported.
   - Secondary action row (3 equal buttons, `min-height: 52px`):
     - `"Del til Keep"` (primary blue): Web Share API with clipboard fallback.
     - `"Kopier"`: Copies formatted note to clipboard with `"Kopiert!"` toast.
     - `"Tøm"`: Opens an accessible confirmation `<dialog>` (`"Vil du tømme hele notatet?"`) before clearing text and undo history, with an optional toggle to also clear `Gbnr`.
5. **Privacy Hint (unobtrusive collapsible footer):**
   - One-line `<details>` reminder that notes containing personal names must be shared to Teams/OneDrive rather than private Google Keep.

---

## 3. State Management
All runtime state lives in a single module-scoped state object inside `app.js`:

| Field | Type | Description |
| :--- | :--- | :--- |
| `isDictating` | `boolean` | User intent flag. Remains `true` across automatic recognition restarts until the user taps `"STOPP"` or a fatal error occurs. |
| `isRecognitionActive` | `boolean` | Tracks whether a `SpeechRecognition` instance is currently running between `onstart` and `onend`. |
| `status` | `'ready' \| 'listening' \| 'error' \| 'unsupported'` | Drives the top status badge dot and Norwegian label. |
| `gbnr` | `string` | Current cadastral parcel identifier (`Gbnr`). |
| `interimText` | `string` | Current uncommitted speech transcript shown only in the preview strip. |
| `undoStack` | `Array<{ prevText: string, afterText: string, addedChunk: string }>` | Stack of committed speech phrases (capped at 25). Popped one step per `"Angre siste"` press. |
| `processedFinalIndices` | `Set<number>` | Tracks finalized `event.results` indices already committed in the active recognition session. |
| `lastCommittedNormalized` | `string` | Normalized form of the most recently committed phrase for cross-restart deduplication. |
| `lastCommittedAt` | `number` | Timestamp (`Date.now()`) of the last committed phrase. |
| `consecutiveNetworkErrors` | `number` | Counts consecutive `network` errors to cap automatic retries cleanly. |
| `lastCursorPos` | `number \| null` | Tracks an explicit mid-text caret position so `"+ Avsnitt"` and `"+ Punkt"` can insert at the cursor if the user positioned it, or at the end otherwise, without re-opening the keyboard. |
| `wakeLockSentinel` | `WakeLockSentinel \| null` | Active screen Wake Lock handle while dictating. |

---

## 4. Android Chrome Web Speech API Handling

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
- Spacing: avoids double spaces when text already ends with whitespace or when the phrase begins with punctuation.
- Capitalization: uppercases the first letter (`toLocaleUpperCase('nb-NO')`) at document start, after sentence-ending punctuation (`[.!?]`), after newlines, or immediately after a bullet prefix (`"- "`).

### Auto-Restart & Error Handling
- On `onend`, interim text is cleared. If `isDictating === true`, recognition restarts after a `200ms` delay (`600ms` after a transient `network` error).
- Error handling:
  - `not-allowed` / `service-not-allowed`: Stops dictation, releases Wake Lock, sets status `"Feil"`, and displays `"Mikrofontilgang avslått. Tillat mikrofon i nettleseren."`.
  - `audio-capture`: Stops dictation, releases Wake Lock, sets status `"Feil"`, and displays `"Fant ingen mikrofon. Sjekk enhetsinnstillingene."`.
  - `no-speech`: Treated as non-fatal; keeps `isDictating = true`, shows `"Ingen tale hørt – lytter fortsatt…"` in the preview strip, and restarts on `onend`.
  - `network`: Retries up to 3 consecutive times with `600ms` delay while showing `"Nettverksfeil – prøver igjen…"`. After 3 consecutive failures, stops gracefully with `"Nettverksfeil. Sjekk mobildekning og prøv igjen."`.
  - `aborted`: Treated as transient when `isDictating === true`; silently ignored when stopping intentionally.

---

## 5. Screen Wake Lock
- When dictation starts, `navigator.wakeLock.request('screen')` is requested (feature-detected and wrapped in `try/catch`).
- A `release` listener clears `wakeLockSentinel` when the OS releases the lock (e.g., tab switch).
- A `document` `visibilitychange` listener automatically re-acquires the Wake Lock whenever `document.visibilityState === 'visible'` and `state.isDictating === true`.
- Stopping dictation releases the Wake Lock immediately.

---

## 6. `localStorage` Schema
Single JSON key: `diktator_v1_state`

```json
{
  "version": 1,
  "gbnr": "9/7",
  "text": "Grensemerke funnet ved bekk.\n\n- Bolten står fast i fjell",
  "updatedAt": "2026-12-23T22:45:00.000Z"
}
```

- Saved synchronously on every `input` event (`gbnr` or `textarea`), every speech commit, quick-action insertion, undo, and clear.
- All `localStorage` calls are wrapped in `try/catch` so restricted browsing modes never throw unhandled exceptions.
- Automatically restored on page load before initial word count and button state calculation.

---

## 7. Export Format & Sharing
Both `"Del til Keep"` and `"Kopier"` generate the same plain-text payload:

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
  - If `navigator.share` is unavailable (e.g., desktop browsers), the formatted text is copied to the clipboard and the toast `"Deling ikke støttet her – kopiert til utklippstavle"` is displayed.

---

## 8. Offline PWA Architecture
- `manifest.webmanifest`: Declares standalone portrait PWA with `./` `start_url` and `scope`, theme color `#15803d`, and `./icon.svg`.
- `sw.js`: Pre-caches `./`, `./index.html`, `./styles.css`, `./app.js`, `./manifest.webmanifest`, and `./icon.svg` under a versioned cache (`diktator-shell-v1.0.0`). Serves static shell assets cache-first with background revalidation so the UI loads instantaneously offline in the field.
