/* Application controller: editor forms, design settings, template picker, multi-CV switcher, and modal/drawer wiring. */
(function (root) {
  'use strict';

  const CVB = (root.CVB = root.CVB || {});
  const { $, $$, esc, toast, store, templates, docs, aiClient, aiActions } = CVB;

  const BLANK = {
    experience: { role: '', company: '', location: '', start: '', end: '', bullets: '' },
    education: { degree: '', school: '', location: '', start: '', end: '', notes: '' },
    projects: { name: '', link: '', desc: '' },
    certifications: { name: '', issuer: '', year: '' },
    languages: { lang: '', level: '' }
  };

  const TITLES = {
    experience: 'Role',
    education: 'Qualification',
    projects: 'Project',
    certifications: 'Certificate',
    languages: 'Language'
  };

  const ADD = {
    experience: 'Add role',
    education: 'Add qualification',
    projects: 'Add project',
    certifications: 'Add certificate',
    languages: 'Add language'
  };

  const FIELDS = {
    experience: [
      ['role', 'Job title'],
      ['company', 'Company'],
      ['location', 'Location'],
      ['start', 'Start', { ph: 'Jan 2021' }],
      ['end', 'End', { ph: 'Present' }],
      [
        'bullets',
        'Key achievements (one per line)',
        { area: 1, wide: 1, rows: 4, ph: 'Led a team of 6 to launch…', improve: true }
      ]
    ],
    education: [
      ['degree', 'Degree or course'],
      ['school', 'School or university'],
      ['location', 'Location'],
      ['start', 'Start'],
      ['end', 'End'],
      ['notes', 'Notes (optional)', { area: 1, wide: 1, rows: 2, improve: true }]
    ],
    projects: [
      ['name', 'Project name'],
      ['link', 'Link', { wide: 1 }],
      ['desc', 'What you built and the outcome', { area: 1, wide: 1, rows: 3, improve: true }]
    ],
    certifications: [
      ['name', 'Certificate'],
      ['issuer', 'Issued by'],
      ['year', 'Year']
    ],
    languages: [
      ['lang', 'Language'],
      ['level', 'Level', { ph: 'Fluent' }]
    ]
  };

  let editorTab = 'content'; // 'content' | 'design' | 'data'
  let tplFilter = 'all'; // 'all' | '1col' | '2col' | 'ats'

  const getPath = (cv, p) => p.split('.').reduce((o, k) => o?.[k], cv);
  function setPath(cv, p, v) {
    const ks = p.split('.');
    let o = cv;
    ks.slice(0, -1).forEach((k) => {
      o = o[k];
    });
    o[ks[ks.length - 1]] = v;
  }

  /* ---------- editor rendering ---------- */
  function fld(path, label, o = {}) {
    const cv = store.getCV();
    const v = getPath(cv, path) ?? '';
    const cls = 'field' + (o.wide ? ' wide' : '');
    const aiReady = aiClient.isConfigured();
    const aiHint = aiClient.missingHint();
    const improveBtn = o.improve
      ? `<button type="button" class="btn sm ghost ai-inline" data-ai-improve="${esc(path)}" data-ai-label="${esc(label)}" ${
          aiReady ? '' : `disabled title="${esc(aiHint)}"`
        }>AI: Improve</button>`
      : '';

    return o.area
      ? `<label class="${cls}"><span class="field-lbl"><span>${esc(label)}</span>${improveBtn}</span><textarea data-p="${esc(
          path
        )}" rows="${o.rows || 3}" placeholder="${esc(o.ph || '')}">${esc(v)}</textarea></label>`
      : `<label class="${cls}"><span>${esc(label)}</span><input data-p="${esc(path)}" value="${esc(
          v
        )}" placeholder="${esc(o.ph || '')}" type="${esc(o.type || 'text')}"></label>`;
  }

  function listEditor(k) {
    const cv = store.getCV();
    return `<div>${cv[k]
      .map(
        (_it, i) => `<div class="item">
      <div class="item-head"><b>${esc(TITLES[k])} ${i + 1}</b><span class="ctrl">
        <button class="btn sm ghost" data-act="up" data-k="${k}" data-i="${i}" title="Move up" ${
          i ? '' : 'disabled'
        }>↑</button>
        <button class="btn sm ghost" data-act="down" data-k="${k}" data-i="${i}" title="Move down" ${
          i < cv[k].length - 1 ? '' : 'disabled'
        }>↓</button>
        <button class="btn sm danger" data-act="del" data-k="${k}" data-i="${i}">Remove</button></span></div>
      <div class="grid">${FIELDS[k].map(([f, l, o]) => fld(`${k}.${i}.${f}`, l, o || {})).join('')}</div></div>`
      )
      .join('')}
      <button class="btn add" data-act="add" data-k="${k}">+ ${esc(ADD[k])}</button></div>`;
  }

  function editorHTML() {
    const cv = store.getCV();
    const p = cv.personal;
    const safeImg = CVB.safePhoto(p.photo);
    const aiReady = aiClient.isConfigured();
    const aiHint = aiClient.missingHint();
    const sec = (title, body, open) =>
      `<details class="sec" ${open ? 'open' : ''}><summary>${esc(
        title
      )}</summary><div class="sec-body">${body}</div></details>`;

    return [
      sec(
        'Personal details',
        `<div class="photo-row">${
          safeImg
            ? `<img src="${esc(safeImg)}" alt="Your photo">`
            : '<div class="ph-empty">No photo</div>'
        }
        <div><label class="btn sm">Upload photo<input type="file" id="photo" accept="image/*" hidden></label> ${
          safeImg ? '<button class="btn sm ghost" data-act="nophoto">Remove</button>' : ''
        }
        <div class="hint">Optional. Many recruiters prefer a CV without one.</div></div></div>
        <div class="grid">${fld('personal.name', 'Full name', { ph: 'Aisha Verma' })}${fld(
          'personal.title',
          'Professional title',
          { ph: 'Product Designer' }
        )}${fld('personal.email', 'Email', { type: 'email' })}${fld('personal.phone', 'Phone', {
          type: 'tel'
        })}${fld('personal.location', 'Location', { ph: 'Lucknow, India' })}${fld(
          'personal.website',
          'Website / portfolio'
        )}${fld('personal.linkedin', 'LinkedIn')}</div>`,
        true
      ),
      sec(
        'Profile summary',
        `<div class="grid">${fld('summary', 'A short introduction, three or four lines', {
          area: 1,
          wide: 1,
          rows: 4,
          ph: 'Product designer with six years of experience…',
          improve: true
        })}</div>
        <div class="sec-ai-row">
          <button type="button" class="btn sm" id="btn-suggest-summary" ${
            aiReady ? '' : `disabled title="${esc(aiHint)}"`
          }>AI: Suggest summary</button>
          ${!aiReady ? `<span class="hint">${esc(aiHint)}</span>` : ''}
        </div>`
      ),
      sec('Experience', listEditor('experience'), true),
      sec('Education', listEditor('education')),
      sec(
        'Skills',
        `<div class="grid">${fld('skills', 'Skills, separated by commas', {
          area: 1,
          wide: 1,
          rows: 3,
          ph: 'Figma, User research, SQL, Public speaking'
        })}</div>`
      ),
      sec('Projects', listEditor('projects')),
      sec('Certifications', listEditor('certifications')),
      sec('Languages', listEditor('languages'))
    ].join('');
  }

  function renderEditor() {
    const ed = $('#ed');
    if (!ed) return;
    const open = $$('details', ed).map((d) => d.open);
    ed.innerHTML = editorHTML();
    $$('details', ed).forEach((d, i) => {
      if (open[i] !== undefined) d.open = open[i];
    });
    updateScore();
  }

  /* ---------- CV strength ---------- */
  function score() {
    const cv = store.getCV();
    const p = cv.personal;
    const L = [
      ['Full name', !!p.name.trim()],
      ['Professional title', !!p.title.trim()],
      ['Email', !!p.email.trim()],
      ['Phone', !!p.phone.trim()],
      ['Location', !!p.location.trim()],
      ['LinkedIn or website', !!(p.linkedin.trim() || p.website.trim())],
      ['A profile of a few lines', cv.summary.trim().length > 80],
      ['A role with achievements', cv.experience.some((e) => e.role && e.bullets.trim())],
      ['Education', cv.education.some((e) => e.degree.trim())],
      ['At least five skills', store.splitSkills(cv).length >= 5]
    ];
    return { pct: Math.round((L.filter((x) => x[1]).length / L.length) * 100), list: L };
  }

  function updateScore() {
    const el = $('#score');
    if (!el) return;
    const s = score();
    el.innerHTML = `<div class="sc-top"><b>CV strength</b><span>${s.pct}%</span></div>
      <div class="bar"><i style="width:${s.pct}%"></i></div>
      <ul class="checks">${s.list
        .map(([l, ok]) => `<li class="${ok ? 'ok' : ''}">${ok ? '✓' : '○'} ${esc(l)}</li>`)
        .join('')}</ul>`;
  }

  /* ---------- template wireframe thumbnails & design panel ---------- */
  function tplThumb(tpl, accent) {
    const soft = CVB.mixWhite(accent, 0.14);
    const bar = `background:${accent}`;
    const softBg = `background:${soft}`;
    if (tpl.id === 'modern') {
      return `<div class="thumb t-thumb-modern"><i style="${bar}"></i><div><b></b><span></span><span></span></div></div>`;
    }
    if (tpl.id === 'studio') {
      return `<div class="thumb t-thumb-studio"><i style="${softBg}"><em style="${bar}"></em></i><div><b style="${softBg}"></b><span></span><span></span></div></div>`;
    }
    if (tpl.id === 'ribbon') {
      return `<div class="thumb t-thumb-ribbon"><div class="th-top"><em style="${softBg}"></em><b style="${bar}"></b></div><div class="th-cols"><i></i><span></span></div></div>`;
    }
    if (tpl.id === 'horizon') {
      return `<div class="thumb t-thumb-horizon"><b style="${softBg}"></b><div class="th-cols"><span></span><i></i></div></div>`;
    }
    if (tpl.id === 'compact') {
      return `<div class="thumb t-thumb-compact"><b style="border-bottom:2px solid ${accent}"></b><div class="th-cols"><span></span><i></i></div></div>`;
    }
    if (tpl.id === 'minimal') {
      return `<div class="thumb t-thumb-minimal"><b style="border-bottom:1px solid ${accent}"></b><div><i></i><span></span></div><div><i></i><span></span></div></div>`;
    }
    if (tpl.id === 'atelier') {
      return `<div class="thumb t-thumb-atelier"><div class="th-top"><em style="${softBg}"></em><b style="border-bottom:2px solid ${accent}"></b></div><span></span><span></span></div>`;
    }
    if (tpl.id === 'heritage') {
      return `<div class="thumb t-thumb-heritage"><b class="ctr" style="border-bottom:1px solid ${accent}"></b><span class="rule" style="border-color:${accent}"></span><span></span></div>`;
    }
    return `<div class="thumb t-thumb-classic"><b class="ctr" style="border-bottom:2px solid ${accent}"></b><span></span><span></span></div>`;
  }

  function filterTemplates(list) {
    if (tplFilter === '1col') return list.filter((t) => t.columns === 1);
    if (tplFilter === '2col') return list.filter((t) => t.columns === 2);
    if (tplFilter === 'ats') return list.filter((t) => t.atsSafe);
    return list;
  }

  function renderDesignPanel() {
    const panel = $('#design-panel');
    if (!panel) return;
    const cv = store.getCV();
    const s = cv.settings;
    const curTpl = templates.getTemplate(s.template);
    const filtered = filterTemplates(templates.TEMPLATES);

    const chips = [
      ['all', 'All'],
      ['1col', 'One-column'],
      ['2col', 'Two-column'],
      ['ats', 'ATS-safe']
    ];

    const seg = (key, items, current) =>
      `<div class="seg-mini">${items
        .map(
          ([val, lbl]) =>
            `<button type="button" data-set="${esc(key)}" data-val="${esc(val)}" aria-pressed="${
              val === current
            }">${esc(lbl)}</button>`
        )
        .join('')}</div>`;

    panel.innerHTML = `
      <div class="panel">
        <div class="design-head"><b>Templates</b><span>${filtered.length} shown</span></div>
        <div class="filter-chips">${chips
          .map(
            ([id, lbl]) =>
              `<button type="button" class="chip ${tplFilter === id ? 'on' : ''}" data-tpl-filter="${id}">${lbl}</button>`
          )
          .join('')}</div>
        <div class="tpl-grid">
          ${filtered
            .map(
              (t) => `<button type="button" class="tpl-card ${
                t.id === s.template ? 'on' : ''
              }" data-tpl="${esc(t.id)}">
                ${tplThumb(t, s.accent)}
                <div class="tpl-meta">
                  <b>${esc(t.name)}</b>
                  <span class="tpl-badges">${t.columns === 1 ? '1-col' : '2-col'}${
                t.atsSafe ? ' · ATS' : ''
              }</span>
                </div>
                <small>${esc(t.desc)}</small>
              </button>`
            )
            .join('')}
        </div>
      </div>

      <div class="panel design-opts">
        <b>Appearance & Page Setup</b>
        <div class="opt-row">
          <span>Accent color</span>
          <div class="sw">${CVB.ACCENTS.map(
            (c) =>
              `<button type="button" data-sw="${c}" style="background:${c}" aria-label="Accent ${c}" aria-pressed="${
                c === s.accent
              }"></button>`
          ).join('')}
          <input type="color" id="custom-accent" value="${esc(s.accent)}" title="Custom accent color"></div>
        </div>
        <div class="opt-row">
          <span>Typography</span>
          <select id="font-select">${Object.entries(CVB.FONT_STACKS)
            .map(
              ([id, f]) =>
                `<option value="${esc(id)}" ${id === s.font ? 'selected' : ''}>${esc(
                  f.label
                )}</option>`
            )
            .join('')}</select>
        </div>
        <div class="opt-row">
          <span>Font size</span>
          ${seg(
            'fontSize',
            [
              ['sm', 'Small'],
              ['md', 'Medium'],
              ['lg', 'Large']
            ],
            s.fontSize
          )}
        </div>
        <div class="opt-row">
          <span>Density / spacing</span>
          ${seg(
            'density',
            [
              ['compact', 'Compact'],
              ['normal', 'Normal'],
              ['relaxed', 'Relaxed']
            ],
            s.density
          )}
        </div>
        <div class="opt-row">
          <span>Paper size</span>
          ${seg(
            'paperSize',
            [
              ['a4', 'A4'],
              ['letter', 'Letter']
            ],
            s.paperSize
          )}
        </div>
        <div class="opt-row">
          <span>Sidebar side ${curTpl.hasSidebar ? '' : '<small class="hint">(2-col only)</small>'}</span>
          ${seg(
            'sidebarSide',
            [
              ['auto', 'Auto'],
              ['left', 'Left'],
              ['right', 'Right']
            ],
            s.sidebarSide
          )}
        </div>
      </div>
    `;
  }

  /* ---------- preview & multi-CV bar ---------- */
  function fit() {
    const w = $('#pv');
    const p = $('#paper');
    if (!w || !p) return;
    const cv = store.getCV();
    const paper = templates.PAPER_SIZES[cv.settings.paperSize] || templates.PAPER_SIZES.a4;
    const z = Math.min(1, (w.clientWidth - 40) / paper.widthPx);
    p.style.zoom = z > 0 ? z : 1;
  }

  function paint() {
    const cv = store.getCV();
    const stage = $('#stage');
    if (stage) stage.innerHTML = templates.paperHTML(cv);
    fit();

    const tpl = templates.getTemplate(cv.settings.template);
    const badge = $('#pv-tpl-badge');
    if (badge) {
      badge.textContent = `${tpl.name} · ${
        cv.settings.paperSize === 'letter' ? 'Letter' : 'A4'
      }`;
    }

    $$('[data-paper-quick]').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.paperQuick === cv.settings.paperSize))
    );

    const sw = $('#swatches');
    if (sw) {
      sw.innerHTML = CVB.ACCENTS.map(
        (c) =>
          `<button type="button" data-sw="${c}" style="background:${c}" aria-label="Accent ${c}" aria-pressed="${
            c === cv.settings.accent
          }"></button>`
      ).join('');
    }
  }

  function renderCVPicker() {
    const ws = store.getWorkspace();
    const sel = $('#cv-select');
    if (sel) {
      sel.innerHTML = ws.items
        .map(
          (it) =>
            `<option value="${esc(it.id)}" ${it.id === ws.activeId ? 'selected' : ''}>${esc(
              it.name
            )}</option>`
        )
        .join('');
    }
    const delBtn = $('#cv-delete');
    if (delBtn) delBtn.disabled = ws.items.length <= 1;
  }

  function setEditorTab(tab) {
    editorTab = tab;
    $$('[data-ed-tab]').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.edTab === tab))
    );
    $('#score')?.classList.toggle('hide', tab !== 'content');
    $('#ed')?.classList.toggle('hide', tab !== 'content');
    $('#design-panel')?.classList.toggle('hide', tab !== 'design');
    $('#data-panel')?.classList.toggle('hide', tab !== 'data');
    if (tab === 'design') renderDesignPanel();
  }

  function setView(v) {
    $$('.view').forEach((s) => s.classList.toggle('on', s.id === 'v-' + v));
    $$('nav.tabs button').forEach((b) =>
      b.setAttribute('aria-selected', String(b.dataset.view === v))
    );
    if (v === 'build') fit();
  }

  function refreshAll() {
    store.saveStore();
    renderCVPicker();
    renderEditor();
    if (editorTab === 'design') renderDesignPanel();
    paint();
    if ($('#ai-drawer')?.classList.contains('open')) aiActions.renderDrawer();
  }

  /* ---------- JSON export/import helpers ---------- */
  function downloadText(filename, content) {
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function importJsonPayload(text, asNew) {
    try {
      const { name, cv } = store.parseImportedJSON(text);
      if (asNew) {
        store.createCVRecord(name, cv);
        toast(`Imported as new CV "${name}"`);
      } else {
        store.replaceActiveCV(cv, name);
        toast(`Replaced current CV from JSON`);
      }
      refreshAll();
    } catch (err) {
      toast(err.message || 'Could not import JSON.');
    }
  }

  /* ---------- AI Settings modal ---------- */
  let aiTestAbort = null;

  function populateAIModal() {
    const s = aiClient.getSettings();
    const model = $('#ai-model');
    const key = $('#ai-api-key');
    const rem = $('#ai-remember');
    const status = $('#ai-test-status');
    if (model) model.value = s.model;
    if (key) key.value = s.apiKey;
    if (rem) rem.checked = Boolean(s.rememberKey);
    if (status) {
      status.textContent = '';
      status.className = 'hint';
    }
  }

  function openAIModal() {
    populateAIModal();
    $('#ai-modal')?.classList.add('open');
  }

  function closeAIModal() {
    if (aiTestAbort) {
      aiTestAbort.abort();
      aiTestAbort = null;
    }
    $('#ai-modal')?.classList.remove('open');
  }

  function saveAIModalForm() {
    aiClient.saveConfig({
      model: $('#ai-model').value,
      apiKey: $('#ai-api-key').value,
      rememberKey: $('#ai-remember').checked
    });
    renderEditor();
    if ($('#ai-drawer')?.classList.contains('open')) aiActions.renderDrawer();
  }

  /* ---------- event wiring ---------- */
  window.addEventListener('resize', fit);

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.closest('#ai-drawer')) {
      aiActions.handleDrawerInput(e);
      return;
    }
    if (!t.dataset || !t.dataset.p) return;
    const cv = store.getCV();
    setPath(cv, t.dataset.p, t.value);
    store.saveStore();
    paint();
    updateScore();
  });

  // Track editor selection/focus so "Improve selected text" knows what the user highlighted.
  function captureEditorSelection(e) {
    const t = e.target;
    if (!t || !t.dataset || !t.dataset.p) return;
    if (t.tagName !== 'TEXTAREA' && t.tagName !== 'INPUT') return;
    const start = t.selectionStart ?? 0;
    const end = t.selectionEnd ?? 0;
    if (end > start) {
      aiActions.setLastSelection({
        path: t.dataset.p,
        label: t.closest('label')?.querySelector('.field-lbl span, span')?.textContent || t.dataset.p,
        start,
        end,
        text: t.value.slice(start, end)
      });
    }
  }
  document.addEventListener('select', captureEditorSelection, true);
  document.addEventListener('mouseup', captureEditorSelection, true);
  document.addEventListener('keyup', captureEditorSelection, true);

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'photo' && t.files[0]) {
      const url = URL.createObjectURL(t.files[0]);
      docs
        .squarePhoto(url)
        .then((dataUrl) => {
          URL.revokeObjectURL(url);
          store.getCV().personal.photo = dataUrl;
          refreshAll();
          toast('Photo added');
        })
        .catch(() => {
          URL.revokeObjectURL(url);
          toast('Could not load that image.');
        });
      t.value = '';
      return;
    }

    if (t.id === 'custom-accent') {
      store.getCV().settings.accent = CVB.safeHex(t.value);
      refreshAll();
      return;
    }

    if (t.id === 'font-select') {
      store.getCV().settings.font = t.value;
      refreshAll();
      return;
    }

    if (t.id === 'cv-select') {
      store.setActiveCV(t.value);
      refreshAll();
      return;
    }

    if (t.id === 'json-file' && t.files[0]) {
      const f = t.files[0];
      const asNew = $('#json-import-mode')?.value !== 'replace';
      f.text()
        .then((txt) => importJsonPayload(txt, asNew))
        .catch(() => toast('Could not read file.'));
      t.value = '';
      return;
    }

  });

  document.addEventListener('click', (e) => {
    const t = e.target;

    if (t.closest('#ai-drawer')) {
      if (t.closest('[data-close-ai-drawer]')) {
        aiActions.closeDrawer();
        return;
      }
      if (t.closest('[data-open-ai-settings]')) {
        openAIModal();
        return;
      }
      aiActions.handleDrawerClick(e);
      return;
    }

    if (t.closest('[data-view]')) {
      setView(t.closest('[data-view]').dataset.view);
      return;
    }

    if (t.closest('[data-ed-tab]')) {
      setEditorTab(t.closest('[data-ed-tab]').dataset.edTab);
      return;
    }

    if (t.closest('[data-tpl-filter]')) {
      tplFilter = t.closest('[data-tpl-filter]').dataset.tplFilter;
      renderDesignPanel();
      return;
    }

    if (t.closest('[data-tpl]')) {
      store.getCV().settings.template = t.closest('[data-tpl]').dataset.tpl;
      refreshAll();
      return;
    }

    if (t.closest('[data-sw]')) {
      store.getCV().settings.accent = t.closest('[data-sw]').dataset.sw;
      refreshAll();
      return;
    }

    if (t.closest('[data-set]')) {
      const b = t.closest('[data-set]');
      store.getCV().settings[b.dataset.set] = b.dataset.val;
      refreshAll();
      return;
    }

    if (t.closest('[data-paper-quick]')) {
      store.getCV().settings.paperSize = t.closest('[data-paper-quick]').dataset.paperQuick;
      refreshAll();
      return;
    }

    if (t.closest('[data-close-reader]')) {
      docs.clearReader();
      return;
    }

    if (t.id === 'btn-suggest-summary') {
      aiActions.openDrawer('suggest-summary');
      return;
    }

    const impBtn = t.closest('[data-ai-improve]');
    if (impBtn) {
      const path = impBtn.dataset.aiImprove;
      const label = impBtn.dataset.aiLabel || path;
      const area = $(`[data-p="${path}"]`);
      const text =
        area && area.selectionEnd > area.selectionStart
          ? area.value.slice(area.selectionStart, area.selectionEnd)
          : '';
      aiActions.openDrawer('improve-text', {
        path,
        label,
        start: area?.selectionStart || 0,
        end: area?.selectionEnd || 0,
        text
      });
      return;
    }

    if (t.closest('[data-open-ai-settings]')) {
      openAIModal();
      return;
    }

    const actBtn = t.closest('[data-act]');
    if (actBtn) {
      const cv = store.getCV();
      const a = actBtn.dataset.act;
      const k = actBtn.dataset.k;
      const i = Number(actBtn.dataset.i);
      if (a === 'add') cv[k].push({ ...BLANK[k] });
      else if (a === 'del') cv[k].splice(i, 1);
      else if (a === 'up' && i > 0) [cv[k][i - 1], cv[k][i]] = [cv[k][i], cv[k][i - 1]];
      else if (a === 'down' && i < cv[k].length - 1) [cv[k][i + 1], cv[k][i]] = [cv[k][i], cv[k][i + 1]];
      else if (a === 'nophoto') cv.personal.photo = '';
      else return;
      refreshAll();
    }
  });

  // Top bar & action buttons
  $('#print')?.addEventListener('click', () => templates.printCV(store.getCV()));

  $('#sample')?.addEventListener('click', () => {
    const sampleCopy = JSON.parse(JSON.stringify(CVB.SAMPLE));
    // Keep current template/paper preferences if user switched them, or use default classic.
    store.replaceActiveCV(sampleCopy, 'Aisha Verma — Sample');
    refreshAll();
    toast('Sample loaded. Edit it or start over.');
  });

  let resetArmed = false;
  $('#reset')?.addEventListener('click', (e) => {
    if (!resetArmed) {
      resetArmed = true;
      e.target.textContent = 'Click again to clear';
      e.target.classList.add('danger');
      setTimeout(() => {
        resetArmed = false;
        e.target.textContent = 'Start over';
        e.target.classList.remove('danger');
      }, 3000);
      return;
    }
    store.replaceActiveCV(store.blankCV(), 'Untitled CV');
    resetArmed = false;
    e.target.textContent = 'Start over';
    e.target.classList.remove('danger');
    refreshAll();
    toast('Cleared');
  });

  // Multi-CV workspace actions
  $('#cv-new')?.addEventListener('click', () => {
    store.createCVRecord(`CV ${store.getWorkspace().items.length + 1}`, store.blankCV());
    refreshAll();
    toast('Created blank CV');
  });

  $('#cv-dup')?.addEventListener('click', () => {
    const rec = store.duplicateActiveCV();
    refreshAll();
    toast(`Duplicated as "${rec.name}"`);
  });

  $('#cv-rename')?.addEventListener('click', () => {
    const cur = store.getActiveRecord();
    const next = window.prompt('Rename this CV:', cur.name);
    if (next && store.renameActiveCV(next)) {
      renderCVPicker();
      toast('Renamed');
    }
  });

  $('#cv-delete')?.addEventListener('click', () => {
    const cur = store.getActiveRecord();
    if (store.getWorkspace().items.length <= 1) return;
    if (window.confirm(`Delete "${cur.name}"?`)) {
      store.deleteCVRecord(cur.id);
      refreshAll();
      toast('Deleted CV');
    }
  });

  // Data tab export / import buttons
  $('#export-native')?.addEventListener('click', () => {
    const slug = (store.getActiveRecord().name || 'cv').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadText(`${slug || 'cv'}.cvb.json`, store.exportNativeJSON());
    toast('Exported CV Builder JSON');
  });

  $('#export-jsonresume')?.addEventListener('click', () => {
    const slug = (store.getActiveRecord().name || 'cv').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadText(`${slug || 'cv'}.resume.json`, store.exportJSONResume());
    toast('Exported JSON Resume');
  });

  $('#import-json-btn')?.addEventListener('click', () => $('#json-file')?.click());

  $('#import-paste-btn')?.addEventListener('click', () => {
    const txt = ($('#json-paste')?.value || '').trim();
    if (!txt) {
      toast('Paste JSON first.');
      return;
    }
    const asNew = $('#json-import-mode')?.value !== 'replace';
    importJsonPayload(txt, asNew);
  });

  // AI Drawer & Settings Modal wiring
  $('#open-ai-drawer')?.addEventListener('click', () => aiActions.openDrawer());
  $('#open-ai-settings')?.addEventListener('click', openAIModal);
  $('#ai-modal-close')?.addEventListener('click', closeAIModal);
  $('#ai-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'ai-modal') closeAIModal();
  });

  $('#ai-toggle-key')?.addEventListener('click', () => {
    const inp = $('#ai-api-key');
    if (!inp) return;
    const isPw = inp.type === 'password';
    inp.type = isPw ? 'text' : 'password';
    $('#ai-toggle-key').textContent = isPw ? 'Hide' : 'Show';
  });

  $('#ai-save-btn')?.addEventListener('click', () => {
    saveAIModalForm();
    closeAIModal();
    toast('AI settings saved');
  });

  $('#ai-clear-key-btn')?.addEventListener('click', () => {
    aiClient.clearKey();
    if ($('#ai-api-key')) $('#ai-api-key').value = '';
    renderEditor();
    if ($('#ai-drawer')?.classList.contains('open')) aiActions.renderDrawer();
    toast('API key cleared from browser storage');
  });

  $('#ai-test-btn')?.addEventListener('click', async () => {
    saveAIModalForm();
    const st = $('#ai-test-status');
    const btn = $('#ai-test-btn');
    if (aiTestAbort) aiTestAbort.abort();
    aiTestAbort = new AbortController();
    if (btn) btn.disabled = true;
    if (st) {
      st.textContent = 'Testing connection…';
      st.className = 'hint';
    }
    try {
      const { ms, model, models } = await aiClient.testConnection(aiTestAbort.signal);
      if ($('#ai-model')) $('#ai-model').value = model;
      if (Array.isArray(models) && models.length && $('#groq-models')) {
        $('#groq-models').innerHTML = models.map((m) => `<option value="${esc(m)}"></option>`).join('');
      }
      if (st) {
        const extra = Array.isArray(models) && models.length ? ` · ${models.length} models loaded` : '';
        st.textContent = `Connected to ${model} (${ms} ms${extra}).`;
        st.className = 'hint ok-txt';
      }
    } catch (err) {
      if (st) {
        st.textContent = err?.message || 'Connection failed.';
        st.className = 'hint err-txt';
      }
    } finally {
      aiTestAbort = null;
      if (btn) btn.disabled = false;
    }
  });

  // Documents view wiring
  const dz = $('#drop');
  const fi = $('#files');
  if (dz && fi) {
    dz.addEventListener('click', () => fi.click());
    dz.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fi.click();
      }
    });
    ['dragenter', 'dragover'].forEach((ev) =>
      dz.addEventListener(ev, (e) => {
        e.preventDefault();
        dz.classList.add('over');
      })
    );
    ['dragleave', 'drop'].forEach((ev) =>
      dz.addEventListener(ev, (e) => {
        e.preventDefault();
        dz.classList.remove('over');
      })
    );
    dz.addEventListener('drop', (e) => docs.ingest(e.dataTransfer.files));
    fi.addEventListener('change', () => {
      docs.ingest(fi.files);
      fi.value = '';
    });
  }

  $('#doclist')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-doc]');
    if (!b) return;
    const d = docs.getDoc(b.dataset.id);
    if (!d) return;
    const a = b.dataset.doc;
    if (a === 'del') {
      docs.removeDoc(d.id);
    } else if (a === 'read') {
      docs.openReader(d);
    } else if (a === 'fill') {
      const parsed = docs.parseCV(d.text);
      const n = docs.applyPatch(parsed);
      refreshAll();
      if (n) {
        toast(`Added ${n} item${n > 1 ? 's' : ''} from ${d.name}`);
      } else {
        const foundAny = Boolean(
          parsed.summary || parsed.skills || parsed.experience.length || parsed.education.length ||
          Object.values(parsed.personal || {}).some(Boolean)
        );
        toast(
          foundAny
            ? 'All detected fields already match or are filled — click + New CV to import fresh.'
            : 'Nothing new found in that document'
        );
      }
      setView('build');
    } else if (a === 'photo') {
      docs
        .squarePhoto(d.dataUrl)
        .then((dataUrl) => {
          store.getCV().personal.photo = dataUrl;
          refreshAll();
          toast('Photo added');
          setView('build');
        })
        .catch(() => toast('Could not load that image.'));
    } else if (a === 'open') {
      docs.openDocFile(d);
    }
  });

  aiActions.setOnDataChanged((opts) => {
    refreshAll();
    if (opts?.fullRefresh) setEditorTab('content');
  });

  // Persist migrated workspace on first boot without wiping legacy data.
  store.saveStore();
  renderCVPicker();
  renderEditor();
  paint();
  docs.renderDocs();
})(window);
