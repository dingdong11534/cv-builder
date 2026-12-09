# CV Builder

A browser-only, zero-build CV / résumé builder. Everything runs directly in the browser using plain HTML, CSS, and vanilla JavaScript (`<script>` tags, no bundler or backend), and is persisted in `localStorage`.

> **Attribution:** Inspired by [Reactive Resume](https://github.com/reactive-resume/reactive-resume) (MIT License). All templates and logic here are implemented independently in plain HTML/CSS/JS under original names.

## Run

- Open `index.html` directly in a browser (`file://`), **or**
- Serve the folder locally:
  ```bash
  cd cv-builder
  python3 -m http.server 8000
  # then open http://localhost:8000
  ```
- An internet connection is only required when importing PDF/DOCX documents (uses CDN `pdf.js` and `mammoth.js`) or calling remote AI APIs.

## Structure

- `index.html` — Page shell, inline `#paper-css` print/template styles (kept inline so print popups work offline and under `file://`), Design/Data panels, AI drawer, and AI Settings modal.
- `css/style.css` — Application UI styles.
- `js/store.js` — CV data schema (`v2`), legacy `cvb.cv.v1` migration, multi-CV workspace (`cvb.cvs.v1`), HTML escaping (`esc()`), and native JSON / JSON Resume import & export.
- `js/templates.js` — Template registry (`TEMPLATES`: 9 templates across 1-column, 2-column, and ATS-safe layouts), typography/density/paper tokens, and A4/Letter multi-page print pipeline.
- `js/docs.js` — Document library (`cvb.docs.v1`), PDF/DOCX/text upload, and regex CV parser.
- `js/ai-client.js` — Groq API settings, key isolation (`sessionStorage` by default), and `callLLM()`.
- `js/ai-actions.js` — Extensible `AI_ACTIONS` registry, schema validator with single retry, and AI drawer UI.
- `js/app.js` — Editor forms, CV strength meter, design picker, multi-CV switcher, and event wiring.

## Features

- **9 templates** (`Classic`, `Modern`, `Minimal`, `Atelier`, `Heritage`, `Ribbon`, `Studio`, `Horizon`, `Compact`) with filter chips (`All`, `One-column`, `Two-column`, `ATS-safe`) and live thumbnails.
- **Appearance & layout controls:** accent color presets + custom color picker, 5 system font stacks, font size (`Small` / `Medium` / `Large`), density (`Compact` / `Normal` / `Relaxed`), paper size (`A4` / `Letter`), and sidebar side (`Auto` / `Left` / `Right`).
- **Reliable multi-page PDF / Print:** exact background color preservation (`print-color-adjust: exact`), A4/Letter `@page` sizing, entry/heading break avoidance, and continuous full-height sidebar backgrounds across pages.
- **Multi-CV workspace & JSON portability:** create/duplicate/rename/delete multiple CVs, plus export/import native CV Builder JSON and standard JSON Resume (`basics`, `work`, `education`, `skills`, `projects`, `certificates`, `languages`).
- **Document library:** upload PDF, DOCX, TXT, or images (`cvb.docs.v1`) and auto-fill fields with regex parsing.
- **Optional BYOK AI Assistant:** suggest summaries, improve selected text/bullets with Original vs Proposed diff, generate a new CV from a prompt (with schema validation & 1 retry), writing review, and job keyword match.

## BYOK AI Setup (Groq)

1. Create a free API key at [console.groq.com](https://console.groq.com) (`gsk_...`).
2. Click **AI Settings** in the top bar.
3. Paste your **Groq API Key** (`gsk_...`).
4. Keep the default model (`openai/gpt-oss-120b`) or pick another Groq model; clicking **Test connection** automatically discovers active models on your Groq account.
5. Click **Test connection**, then **Save**.

## Privacy & Security

- Requests go **directly from your browser** to `https://api.groq.com/openai/v1`; there is no intermediate backend.
- Your CV content is transmitted to Groq only when you click an AI action or **Test connection**.
- Your API key is stored in `sessionStorage` (`cvb.ai.key.v1`) by default and cleared when the tab closes. Checking **Remember API key on this device** copies it to `localStorage`; unchecking or clicking **Clear key** deletes it from `localStorage`.
- API keys are never logged, placed in URLs, saved inside CV records (`cvb.cv.v1` / `cvb.cvs.v1`), or included in JSON exports.
- Browser storage is not a secure vault—use a restricted, low-spend API key.
- All user input, imported document text, and AI responses are HTML-escaped via `esc()` or assigned via `textContent`; AI prompts wrap external text in data tags and instruct the model never to invent employers, degrees, dates, or metrics.

## Extending the App

### Adding a Template
1. Add a template object to `TEMPLATES` in [js/templates.js](js/templates.js) with `{ id, name, columns, atsSafe, hasSidebar, defaultSide, bleed, desc, render }`. Escape all rendered fields with `CVB.esc()`.
2. Add matching `.t-<id>` CSS rules inside `<style id="paper-css">` in [index.html](index.html).
3. (Optional) Add a wireframe mini-thumbnail branch in `tplThumb()` in [js/app.js](js/app.js).

### Adding an AI Action
1. Add a new object to `AI_ACTIONS` in [js/ai-actions.js](js/ai-actions.js) with `{ id, label, desc, buildPrompt(ctx), validate(data, ctx), apply(result, ctx) }`.
2. Add any action-specific input or result card branch inside `renderDrawer()` / `renderResultHTML()` / `handleDrawerClick()` in [js/ai-actions.js](js/ai-actions.js), ensuring all rendered strings pass through `CVB.esc()`.

## Manual Verification Checklist

- [ ] **Legacy migration:** Seed `localStorage.setItem('cvb.cv.v1', JSON.stringify({ personal: { name: 'Old User' }, settings: { template: 'modern', accent: '#4b2e83' } }))`, reload, and verify all existing fields appear intact with default `v2` settings (`font: 'sans'`, `paperSize: 'a4'`).
- [ ] **Print & PDF (A4 & Letter, all 9 templates):** Load sample + add 3+ experiences with bullets to force 2+ pages. Verify `Classic`, `Modern` (left & right), `Minimal`, `Atelier`, `Heritage`, `Ribbon`, `Studio`, `Horizon`, and `Compact` via **Print / Save as PDF**:
  - No collapsed text column in `Modern`.
  - Colored sidebars (`Modern`, `Studio`) and banners (`Ribbon`, `Horizon`) render even when browser "Background graphics" is unchecked.
  - Page 2 has clean top margins, no split `.entry` cards, and continuous sidebar background in `Modern` and `Studio`.
- [ ] **Template filters & design controls:** Test `All`, `One-column`, `Two-column`, `ATS-safe` chips; switch fonts, font sizes, density, custom accent color, and A4/Letter.
- [ ] **JSON Export / Import:** Export native JSON and JSON Resume; verify no API key appears in either file; import back as a new CV and confirm original CV remains untouched.
- [ ] **AI Settings & errors:** Verify AI buttons are disabled with a helpful hint when no key is set; test `401`, `429`, CORS/network error, and malformed JSON error handling; verify `Remember` toggle stores/removes key in `localStorage`.
- [ ] **AI Actions (live or mocked):**
  - `Suggest summary` returns 2–3 options and applies chosen summary.
  - `Improve selected text` displays Original vs Proposed with Accept and Reject.
  - `Generate CV from prompt` retries once on invalid JSON schema, shows missing fields, and **Create new CV from this** creates a separate CV without overwriting the active one.
  - Test **Cancel** mid-request (`AbortController`) and confirm double-clicks are blocked while loading.
