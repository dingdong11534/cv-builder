/* Document library (cvb.docs.v1), PDF/DOCX/text ingestion, and regex CV parsing. */
(function (root) {
  'use strict';

  const CVB = (root.CVB = root.CVB || {});
  const DOCS_KEY = 'cvb.docs.v1';

  let docs = [];
  try {
    docs = JSON.parse(localStorage.getItem(DOCS_KEY)) || [];
    if (!Array.isArray(docs)) docs = [];
  } catch (_e) {
    docs = [];
  }
  let readingId = null;

  function saveDocs() {
    const slim = docs.map((d) => ({
      ...d,
      dataUrl: (d.dataUrl || '').length < 700000 ? d.dataUrl : ''
    }));
    try {
      localStorage.setItem(DOCS_KEY, JSON.stringify(slim));
    } catch (_e) {
      CVB.toast('Storage is full, so documents stay open for this visit only.');
    }
  }

  function kindOf(f) {
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (ext === 'pdf' || f.type === 'application/pdf') return 'pdf';
    if (ext === 'docx') return 'docx';
    if (/^image\//.test(f.type) || /^(png|jpe?g|webp|gif)$/.test(ext)) return 'image';
    if (/^(txt|md|rtf|csv|json)$/.test(ext) || f.type.startsWith('text/')) return 'text';
    return null;
  }

  const toDataURL = (f) =>
    new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = rej;
      r.readAsDataURL(f);
    });

  function dataURLtoBlob(d) {
    const [h, b] = String(d || '').split(',');
    const mime = (h.match(/:(.*?);/) || [])[1] || 'application/octet-stream';
    const bin = atob(b || '');
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: mime });
  }

  // Group PDF text items into visual lines while preserving multi-column order and wide horizontal gaps.
  function linesFromItems(items) {
    const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
    const rows = [];
    for (const it of sorted) {
      let row = rows.find((r) => Math.abs(r.y - it.y) <= 3);
      if (!row) {
        row = { y: it.y, h: it.h || 10, items: [] };
        rows.push(row);
      }
      row.items.push(it);
      if (it.h > row.h) row.h = it.h;
    }

    const lines = [];
    let prevY = null;
    for (const row of rows) {
      row.items.sort((a, b) => a.x - b.x);
      let text = '';
      let lastEnd = null;
      for (const it of row.items) {
        if (lastEnd !== null) {
          const gap = it.x - lastEnd;
          if (gap > Math.max(8, row.h * 0.7)) text += '  ';
          else if (gap > Math.max(1.5, row.h * 0.18) && !text.endsWith(' ')) text += ' ';
        }
        text += it.str;
        lastEnd = it.x + it.w;
      }
      text = text.replace(/\s{3,}/g, '  ').trim();
      if (!text) continue;
      if (prevY !== null && prevY - row.y > row.h * 1.75) lines.push('');
      lines.push(text);
      prevY = row.y;
    }
    return lines;
  }

  async function readPdf(f) {
    if (typeof pdfjsLib === 'undefined') {
      throw new Error('PDF.js failed to load. Check your internet connection.');
    }
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise;
    let out = '';
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const c = await page.getTextContent();
      const items = c.items
        .filter((it) => it.str && it.str.trim())
        .map((it) => ({
          str: it.str,
          x: it.transform[4],
          y: it.transform[5],
          w: it.width || 0,
          h: it.height || 10
        }));

      // Find a real two-column split (requires section headings in BOTH columns to avoid 3-col skill grids).
      let bestSplit = null;
      let bestGap = -1;
      for (const frac of [0.32, 0.36, 0.4, 0.44, 0.5, 0.56, 0.62]) {
        const sx = vp.width * frac;
        const bodyStart = items.reduce((topY, it) => {
          const spansAcross = it.x < sx - 15 && it.x + it.w > sx + 30;
          return spansAcross ? Math.min(topY, it.y) : topY;
        }, vp.height + 10);
        const bodyItems = items.filter((it) => it.y < bodyStart - 2);
        const leftBody = bodyItems.filter((it) => it.x + it.w <= sx + 2);
        const rightBody = bodyItems.filter((it) => it.x >= sx - 2);
        if (leftBody.length + rightBody.length !== bodyItems.length) continue;
        if (leftBody.length < 4 || rightBody.length < 4) continue;
        const leftMaxX = Math.max(...leftBody.map((it) => it.x + it.w));
        const rightMinX = Math.min(...rightBody.map((it) => it.x));
        const gap = rightMinX - leftMaxX;
        if (gap < 6) continue;
        const leftHasHead = linesFromItems(leftBody).some((l) => headOf(l));
        const rightHasHead = linesFromItems(rightBody).some((l) => headOf(l));
        if (leftHasHead && rightHasHead && gap > bestGap) {
          bestGap = gap;
          bestSplit = {
            headerItems: items.filter((it) => it.y >= bodyStart - 2),
            leftBody,
            rightBody
          };
        }
      }

      const pageLines = [];
      if (bestSplit) {
        if (bestSplit.headerItems.length) pageLines.push(...linesFromItems(bestSplit.headerItems), '');
        pageLines.push(...linesFromItems(bestSplit.leftBody), '', ...linesFromItems(bestSplit.rightBody));
      } else {
        pageLines.push(...linesFromItems(items));
      }

      out += pageLines.join('\n') + '\n\n';
    }
    return out;
  }

  async function ingest(files) {
    const list = [...files];
    let ok = 0;
    for (const f of list) {
      const type = kindOf(f);
      if (!type) {
        CVB.toast(`${f.name}: save old .doc files as .docx or PDF first.`);
        continue;
      }
      if (f.size > 10e6) {
        CVB.toast(`${f.name} is over 10 MB.`);
        continue;
      }
      CVB.toast(`Reading ${f.name}…`);
      try {
        const d = {
          id: CVB.uid(),
          name: f.name,
          type,
          size: f.size,
          added: Date.now(),
          text: '',
          dataUrl: ''
        };
        if (type === 'pdf') d.text = await readPdf(f);
        else if (type === 'docx') {
          if (typeof mammoth === 'undefined') {
            throw new Error('Mammoth failed to load.');
          }
          d.text = (await mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() })).value;
        } else if (type === 'text') d.text = await f.text();
        if (f.size <= 2e6) d.dataUrl = await toDataURL(f);
        d.text = (d.text || '').replace(/\n{3,}/g, '\n\n').trim();
        docs.unshift(d);
        ok++;
      } catch (_err) {
        CVB.toast(`Couldn't read ${f.name}.`);
      }
    }
    if (ok) {
      saveDocs();
      renderDocs();
      CVB.toast(`${ok} document${ok > 1 ? 's' : ''} added`);
    }
  }

  function renderDocs() {
    const { $, esc, fmtSize } = CVB;
    const countEl = $('#dcount');
    const listEl = $('#doclist');
    if (countEl) {
      countEl.innerHTML = docs.length ? `<span class="count">${docs.length}</span>` : '';
    }
    if (!listEl) return;

    listEl.innerHTML = docs.length
      ? docs
          .map((d) => {
            const words = d.text ? d.text.split(/\s+/).filter(Boolean).length : 0;
            const safeId = esc(d.id);
            return `<div class="doc">
              <div class="doc-ic">${esc(String(d.type || '').toUpperCase())}</div>
              <div class="doc-meta"><b>${esc(d.name)}</b><span>${esc(
              fmtSize(d.size)
            )} · added ${esc(
              new Date(d.added).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
            )}${d.text ? ` · ${words} words read` : ''}</span></div>
              <div class="doc-acts">
                ${
                  d.text
                    ? `<button class="btn sm" data-doc="fill" data-id="${safeId}">Fill my CV from this</button><button class="btn sm ghost" data-doc="read" data-id="${safeId}">Read text</button>`
                    : ''
                }
                ${
                  d.type === 'image' && d.dataUrl
                    ? `<button class="btn sm" data-doc="photo" data-id="${safeId}">Use as my photo</button>`
                    : ''
                }
                ${
                  d.dataUrl
                    ? `<button class="btn sm ghost" data-doc="open" data-id="${safeId}">Open file</button>`
                    : ''
                }
                <button class="btn sm danger" data-doc="del" data-id="${safeId}">Delete</button>
              </div></div>`;
          })
          .join('')
      : `<p class="empty" style="margin-top:14px">No documents yet. Upload your current CV, certificates, a cover letter or a photo, and the builder will read them so you don't retype anything.</p>`;
  }

  function openReader(d) {
    const { $, esc } = CVB;
    readingId = d.id;
    const r = $('#reader');
    if (!r) return;
    r.innerHTML = `<div class="rd-head"><b>${esc(
      d.name
    )}</b><button class="btn sm ghost" data-close-reader="1">Close</button></div><pre></pre>`;
    // Assign extracted text via textContent so untrusted document text is never parsed as HTML.
    r.querySelector('pre').textContent = d.text || '';
  }

  function clearReader() {
    readingId = null;
    const r = CVB.$('#reader');
    if (r) {
      r.innerHTML =
        '<p class="empty">Choose <b>Read text</b> on a document to see what the builder found in it.</p>';
    }
  }

  function applyPatch(pt) {
    const cv = CVB.store.getCV();
    let n = 0;
    for (const [k, v] of Object.entries(pt.personal || {})) {
      if (v && !cv.personal[k]) {
        cv.personal[k] = v;
        n++;
      }
    }
    if (pt.summary && !cv.summary.trim()) {
      cv.summary = pt.summary;
      n++;
    }
    if (pt.skills && !cv.skills.trim()) {
      cv.skills = pt.skills;
      n++;
    }
    for (const k of ['experience', 'education', 'projects', 'certifications', 'languages']) {
      const add = pt[k] || [];
      if (!add.length) continue;
      const has = cv[k].some((x) => Object.values(x).some(Boolean));
      if (!has) {
        cv[k] = add;
        n += add.length;
        continue;
      }
      const keys = new Set(cv[k].map((x) => Object.values(x).slice(0, 2).join('|').toLowerCase()));
      add.forEach((x) => {
        const key = Object.values(x).slice(0, 2).join('|').toLowerCase();
        if (!keys.has(key)) {
          cv[k].push(x);
          keys.add(key);
          n++;
        }
      });
    }
    return n;
  }

  function squarePhoto(src) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = c.height = 320;
        const x = c.getContext('2d');
        const s = Math.min(img.width, img.height);
        x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 320, 320);
        res(c.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = () => rej(new Error('Invalid image file'));
      img.src = src;
    });
  }

  /* ---------- regex parsing for uploaded CVs ---------- */
  const MONTHS = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?';
  const DATE = new RegExp(
    `((?:${MONTHS}\\s+)?(?:19|20)\\d{2}|present|current)\\s*(?:–|—|-|to)\\s*((?:${MONTHS}\\s+)?(?:19|20)\\d{2}|present|current)`,
    'i'
  );
  const HEADS = [
    ['summary', /^(professional\s+)?(summary|profile|about(\s*me)?|objective|personal\s*statement)$/i],
    ['experience', /^(professional\s+|work\s+|relevant\s+)?(experience|employment|work\s*history|career\s*history)$/i],
    ['education', /^(education|academic\s*background|qualifications|education\s*&\s*training)$/i],
    ['skills', /^((technical|core|key)\s+)?(skills|competencies|expertise|tools)$/i],
    ['projects', /^(projects|key\s*projects|portfolio)$/i],
    ['certifications', /^(certifications?|certificates?|licen[cs]es?|awards|achievements)$/i],
    ['languages', /^languages?$/i]
  ];

  // Collapse letter-spaced PDF headings like "P R O F I L E" or "E D U C AT I O N".
  function deSpaceHeading(t) {
    if (/^(?:[A-Za-z]{1,3}\s+){2,}[A-Za-z]{1,3}$/.test(t)) {
      return t
        .split(/\s{2,}/)
        .map((w) => w.replace(/\s+/g, ''))
        .join(' ');
    }
    return t;
  }

  function headOf(l) {
    const raw = l.trim().replace(/[:：]$/, '').replace(/\s+/g, ' ');
    if (!raw || raw.length > 50) return null;
    const t = deSpaceHeading(raw);
    let h = HEADS.find(([, r]) => r.test(t));
    if (!h && t !== raw) {
      const tight = raw.replace(/\s+/g, '');
      h = HEADS.find(([, r]) => r.test(tight));
    }
    return h ? h[0] : null;
  }

  const isBullet = (l) => /^[-•*▪◦●]/.test(l);

  // Join wrapped continuation lines while preserving real line breaks.
  function joinWrapped(lines) {
    const out = [];
    for (const raw of lines) {
      const l = raw.trim();
      if (!l) continue;
      if (!out.length) {
        out.push(l);
        continue;
      }
      const prev = out[out.length - 1];
      const prevContinues = /[-,&/]$|\b(?:and|or|the|of|to|for|with|in|on|by|from|a|an|that|as|at)$/i.test(prev);
      const startsLower = /^[a-z]/.test(l);
      if (!isBullet(l) && !headOf(l) && (startsLower || prevContinues)) {
        out[out.length - 1] = prev.endsWith('-') ? prev.slice(0, -1) + l : prev + ' ' + l;
      } else {
        out.push(l);
      }
    }
    return out;
  }

  function blocks(text, dateDriven = false) {
    const lines = (text || '').replace(/\r/g, '').split('\n').map((s) => s.trim());
    if (!lines.some(Boolean)) return [];

    if (dateDriven && lines.some((l) => DATE.test(l))) {
      const out = [];
      let cur = [];
      let curHasDate = false;
      for (let idx = 0; idx < lines.length; idx++) {
        const l = lines[idx];
        if (!l) continue;
        const hasDate = DATE.test(l);
        const upcomingDate = lines.slice(idx, idx + 5).some((x) => DATE.test(x));
        const looksLikeNewHeader =
          curHasDate &&
          cur.length > 1 &&
          upcomingDate &&
          (/·|\|/.test(l) || (lines[idx + 1] && /·|\|/.test(lines[idx + 1]) && !isBullet(l)));
        if (hasDate) {
          if (curHasDate) {
            out.push(cur);
            cur = [l];
          } else {
            cur.push(l);
            curHasDate = true;
          }
        } else if (looksLikeNewHeader) {
          out.push(cur);
          cur = [l];
          curHasDate = false;
        } else {
          cur.push(l);
        }
      }
      if (cur.length) out.push(cur);
      return out;
    }

    if (/\n\s*\n/.test(text)) {
      return text
        .split(/\n\s*\n/)
        .map((b) =>
          b
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
        )
        .filter((b) => b.length);
    }

    const out = [];
    for (const l of lines.filter(Boolean)) {
      const cur = out[out.length - 1];
      const dated = DATE.test(l);
      if (!cur) out.push([l]);
      else if (isBullet(l)) cur.push(l);
      else if (dated && cur.length === 1 && !DATE.test(cur[0])) cur.push(l);
      else if (dated || cur.some((x) => DATE.test(x) || isBullet(x))) out.push([l]);
      else cur.push(l);
    }
    return out;
  }

  function splitOrg(str) {
    let parts = str.split(/\s+(?:at|@)\s+|\s+[·|]\s+|\s+·\s+/);
    if (parts.length === 1) parts = str.split(/\s+[–—]\s+/);
    if (parts.length > 1) return [parts[0].trim(), parts.slice(1).join(' · ').trim()];
    return [str.trim(), ''];
  }

  const LOC_LINE = /^[A-ZÀ-ÿ][\w .'-]+(?:,\s*[A-Za-zÀ-ÿ][\w .'-]{1,24}|\s*\([A-Z]{3,4}\))?$/;

  function entry(b) {
    const joined = b.join('\n');
    const m = joined.match(DATE);
    const start = m ? m[1] : '';
    const end = m ? m[2] : '';

    // Merge wrapped role/company lines that appeared before or on the DATE line.
    const dateIdx = b.findIndex((l) => DATE.test(l));
    let headerLines = [];
    let bodyLines = [];
    if (dateIdx >= 0) {
      headerLines = b.slice(0, dateIdx + 1).map((l) =>
        l.replace(DATE, '').replace(/^[\s|·,–—-]+|[\s|·,–—-]+$/g, '').trim()
      ).filter(Boolean);
      bodyLines = b.slice(dateIdx + 1);
    } else {
      headerLines = [b[0]];
      bodyLines = b.slice(1);
    }

    while (
      bodyLines.length &&
      (/[&·,/\-]$/.test(headerLines[headerLines.length - 1] || '') ||
        /\b(?:of|&|for|and)$/i.test(headerLines[headerLines.length - 1] || '')) &&
      !DATE.test(bodyLines[0])
    ) {
      headerLines.push(bodyLines.shift().trim());
    }
    const combinedHead = headerLines.join(' ').replace(/\s+/g, ' ').trim();
    let [h1, h2] = splitOrg(combinedHead);
    if (!h2 && bodyLines.length && bodyLines[0].length < 55 && !/[.!?]$/.test(bodyLines[0])) {
      // Only take second line as company if it doesn't look like a city/state location.
      if (!/,\s*[A-Za-z]{2,}/.test(bodyLines[0])) {
        h2 = bodyLines.shift().trim();
      }
    }

    let loc = '';
    if (
      bodyLines.length &&
      bodyLines[0].length <= 45 &&
      !/[.!?]$/.test(bodyLines[0]) &&
      (LOC_LINE.test(bodyLines[0]) || bodyLines[0].includes(','))
    ) {
      loc = bodyLines.shift().trim();
    }

    const rest = joinWrapped(bodyLines).map((l) => l.replace(/^[-•*▪◦●]\s*/, ''));
    return { h1, h2, loc, start, end, rest };
  }

  function parseCV(text) {
    const lines = (text || '')
      .replace(/\r/g, '')
      .split('\n')
      .map((l) => l.replace(/\s+$/g, ''));
    const all = lines.join('\n');
    const out = { personal: {}, sections: {} };

    const em = all.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/);
    if (em) out.personal.email = em[0];
    const ph = all.match(/(\+?\d[\d\s().-]{7,}\d)/);
    if (ph) out.personal.phone = ph[1].trim();
    const li = all.match(/(https?:\/\/)?(www\.)?linkedin\.com\/[^\s|,]+/i);
    if (li) out.personal.linkedin = li[0];

    // Inspect header tokens (split inline contact bars on ·, |, or 2+ spaces) for location, name, title, website.
    const firstSecIdx = lines.findIndex((l) => headOf(l));
    const headerSlice = (firstSecIdx >= 0 ? lines.slice(0, firstSecIdx) : lines.slice(0, 12))
      .map((l) => l.trim())
      .filter(Boolean);
    const headerText = headerSlice.join('\n');

    const absWeb = (headerText.match(/https?:\/\/[^\s|,]+/gi) || []).find((u) => !/linkedin/i.test(u)) ||
      (all.match(/https?:\/\/[^\s|,]+/gi) || []).find((u) => !/linkedin/i.test(u));
    if (absWeb) {
      out.personal.website = absWeb;
    } else {
      const findBare = (src) =>
        (src.match(/(?:^|[\s·|])([a-z0-9-]+\.(?:com|dev|io|app|org|net|co|design|me|example)(?:\/[^\s|,]+)?)/gi) || [])
          .map((m) => m.replace(/^[\s·|]+/, '').trim())
          .find((u) => !/linkedin\.com/i.test(u) && (!em || !em[0].includes(u)));
      const bareWeb = findBare(headerText) || findBare(all);
      if (bareWeb) out.personal.website = bareWeb;
    }

    const headerTokens = headerSlice.flatMap((l) => l.split(/\s*[·|]\s*|\s{2,}/)).map((x) => x.trim()).filter(Boolean);
    const loc = headerTokens.find(
      (t) =>
        /^[A-ZÀ-ÿ][\w .'-]+,\s*[A-Za-zÀ-ÿ][\w .'-]{1,24}$/.test(t) &&
        t.length < 45 &&
        !/@/.test(t) &&
        !/\b(RN|BSN|PhD|MD|Hons)\b/.test(t)
    );
    if (loc) out.personal.location = loc;

    const isContactLine = (l) =>
      /@/.test(l) ||
      /linkedin\.com/i.test(l) ||
      /\+?\d[\d\s().-]{6,}\d/.test(l) ||
      (out.personal.website && l.includes(out.personal.website)) ||
      (out.personal.location && l === out.personal.location);

    const nonContact = headerSlice.filter((l) => !isContactLine(l));
    const ni = nonContact.findIndex((l) =>
      /^\p{L}[\p{L}.'-]*(?:\s+\p{L}[\p{L}.'-]*){1,3}(?:,\s*[A-Za-z.]{2,10})*$/u.test(l)
    );
    if (ni >= 0) {
      out.personal.name = nonContact[ni];
      const titleParts = [];
      for (let j = ni + 1; j < nonContact.length && titleParts.length < 2; j++) {
        const t = nonContact[j];
        if (t.length < 75 && !DATE.test(t) && !isContactLine(t)) titleParts.push(t);
        else break;
      }
      if (titleParts.length) out.personal.title = titleParts.join(' ');
    }

    let cur = null;
    for (const l of lines) {
      const h = headOf(l);
      if (h) {
        cur = h;
        out.sections[h] = out.sections[h] || [];
        continue;
      }
      if (cur) {
        if (cur === 'summary' && isContactLine(l)) continue;
        out.sections[cur].push(l);
      }
    }

    const S = (k) => (out.sections[k] || []).join('\n').trim();
    out.summary = joinWrapped(out.sections.summary || []).join(' ');
    out.skills = S('skills')
      .split(/[\n,;|•·]+|\s{2,}/)
      .map((s) => s.replace(/^[-*•\s]+|[-*•\s]+$/g, '').trim())
      .filter(Boolean)
      .join(', ');

    out.experience = blocks(S('experience'), true).map((b) => {
      const e = entry(b);
      return {
        role: e.h1,
        company: e.h2,
        location: e.loc,
        start: e.start,
        end: e.end,
        bullets: e.rest.join('\n')
      };
    });

    out.education = blocks(S('education'), true).map((b) => {
      const e = entry(b);
      return {
        degree: e.h1,
        school: e.h2,
        location: e.loc,
        start: e.start,
        end: e.end,
        notes: e.rest.join('\n')
      };
    });

    out.projects = blocks(S('projects')).map((b) => {
      const firstLine = b[0] || '';
      const full = b.join(' ');
      const linkMatch =
        full.match(/https?:\/\/\S+/) ||
        full.match(/\b(?:github\.com|[a-z0-9-]+\.(?:dev|io|app|com|example))\/\S+/i);
      const link = linkMatch ? linkMatch[0] : '';
      const namePart = link ? firstLine.replace(link, '').trim() : firstLine;
      const rest = link ? b.slice(1).map((x) => x.replace(link, '').trim()).filter(Boolean) : b.slice(1);
      return { name: namePart, link, desc: rest.join(' ') };
    });

    out.certifications = blocks(S('certifications')).map((b) => {
      const joined = b.join(' ').replace(/\s+/g, ' ').trim();
      const ym = joined.match(/\b((?:19|20)\d{2})\b/);
      const year = ym ? ym[1] : '';
      const clean = joined.replace(/\b(?:19|20)\d{2}\b/, '').replace(/[\s·]+$/, '').trim();
      const [name, issuer] = splitOrg(clean);
      return { name, issuer, year };
    });

    out.languages = S('languages')
      .split(/\n|,|;|•/)
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => {
        const p = x.split(/\s*[-–—:|(]\s*/);
        if (p.length > 1) return { lang: p[0].replace(/\)$/, ''), level: p[1].replace(/\)$/, '') };
        const m = x.match(/^(\S+)\s+(.+)$/);
        return m ? { lang: m[1], level: m[2] } : { lang: x, level: '' };
      });

    return out;
  }

  function getDoc(id) {
    return docs.find((x) => x.id === id);
  }

  function removeDoc(id) {
    docs = docs.filter((x) => x.id !== id);
    saveDocs();
    renderDocs();
    if (readingId === id) clearReader();
  }

  function openDocFile(d) {
    const u = URL.createObjectURL(dataURLtoBlob(d.dataUrl));
    window.open(u, '_blank');
  }

  CVB.docs = {
    ingest,
    renderDocs,
    openReader,
    clearReader,
    applyPatch,
    parseCV,
    squarePhoto,
    getDoc,
    removeDoc,
    openDocFile
  };
})(window);
