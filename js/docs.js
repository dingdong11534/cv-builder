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
      const c = await page.getTextContent();
      let lastY = null;
      let line = '';
      for (const it of c.items) {
        if (!it.str && !it.hasEOL) continue;
        const y = Math.round(it.transform[5]);
        if (lastY !== null && Math.abs(y - lastY) > 2) {
          out += line.trim() + '\n';
          if (lastY - y > (it.height || 10) * 1.8) out += '\n';
          line = '';
        }
        line += it.str;
        lastY = y;
      }
      out += line.trim() + '\n\n';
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
  const DATE =
    /((?:[A-Za-z]{3,9}\.?\s+)?(?:19|20)\d{2}|present|current)\s*(?:–|—|-|to)\s*((?:[A-Za-z]{3,9}\.?\s+)?(?:19|20)\d{2}|present|current)/i;
  const HEADS = [
    ['summary', /^(professional\s+)?(summary|profile|about( me)?|objective|personal statement)$/i],
    ['experience', /^(professional\s+|work\s+|relevant\s+)?(experience|employment|work history|career history)$/i],
    ['education', /^(education|academic background|qualifications|education & training)$/i],
    ['skills', /^((technical|core|key)\s+)?(skills|competencies|expertise|tools)$/i],
    ['projects', /^(projects|key projects|portfolio)$/i],
    ['certifications', /^(certifications?|certificates?|licen[cs]es?|awards|achievements)$/i],
    ['languages', /^languages?$/i]
  ];

  function headOf(l) {
    const t = l.trim().replace(/[:：]$/, '').replace(/\s+/g, ' ');
    if (t.length > 40) return null;
    const h = HEADS.find(([, r]) => r.test(t));
    return h ? h[0] : null;
  }

  const isBullet = (l) => /^[-•*▪◦●]/.test(l);

  function blocks(text) {
    const ls = (text || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!ls.length) return [];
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
    for (const l of ls) {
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

  function entry(b) {
    const joined = b.join('\n');
    const m = joined.match(DATE);
    const start = m ? m[1] : '';
    const end = m ? m[2] : '';
    const clean = b
      .map((l) => (m ? l.replace(DATE, '').replace(/^[\s|·,–—-]+|[\s|·,–—-]+$/g, '').trim() : l))
      .filter(Boolean);
    const heads = clean.filter((l) => !isBullet(l));
    let h1 = heads[0] || '';
    let h2 = heads[1] || '';
    if (!h2) {
      const parts = h1.split(/\s+(?:at|@)\s+|\s+[|–—]\s+|,\s+/);
      if (parts.length > 1) {
        h1 = parts[0];
        h2 = parts[1];
      }
    }
    const i1 = clean.indexOf(heads[0]);
    const i2 = heads[1] ? clean.indexOf(heads[1]) : -1;
    const rest = clean
      .filter((_, i) => i !== i1 && i !== i2)
      .map((l) => l.replace(/^[-•*▪◦●]\s*/, ''));
    return { h1, h2, start, end, rest };
  }

  function parseCV(text) {
    const lines = (text || '')
      .replace(/\r/g, '')
      .split('\n')
      .map((l) => l.replace(/\s+$/, ''));
    const ne = lines.map((l) => l.trim()).filter(Boolean);
    const all = lines.join('\n');
    const out = { personal: {}, sections: {} };
    const em = all.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/);
    if (em) out.personal.email = em[0];
    const ph = all.match(/(\+?\d[\d\s().-]{7,}\d)/);
    if (ph) out.personal.phone = ph[1].trim();
    const li = all.match(/(https?:\/\/)?(www\.)?linkedin\.com\/[^\s|,]+/i);
    if (li) out.personal.linkedin = li[0];
    const web = (all.match(/https?:\/\/[^\s|,]+/gi) || []).find((u) => !/linkedin/i.test(u));
    if (web) out.personal.website = web;
    const loc = ne.slice(0, 8).find((l) => /^[A-Z][\w .'-]+,\s*[A-Z][\w .'-]+$/.test(l) && l.length < 50);
    if (loc) out.personal.location = loc;
    const ni = ne
      .slice(0, 4)
      .findIndex((l) => /^\p{L}[\p{L}.'-]*(\s\p{L}[\p{L}.'-]*){1,3}$/u.test(l) && !headOf(l));
    if (ni >= 0) {
      out.personal.name = ne[ni];
      const t = ne[ni + 1];
      if (t && t.length < 70 && !/[@|\d]/.test(t) && !headOf(t)) out.personal.title = t;
    }
    let cur = null;
    for (const l of lines) {
      const h = headOf(l);
      if (h) {
        cur = h;
        out.sections[h] = out.sections[h] || [];
        continue;
      }
      if (cur) out.sections[cur].push(l);
    }
    const S = (k) => (out.sections[k] || []).join('\n').trim();
    out.summary = S('summary');
    out.skills = S('skills')
      .split(/[\n,;|•·]+/)
      .map((s) => s.replace(/^[-*\s]+/, '').trim())
      .filter(Boolean)
      .join(', ');
    out.experience = blocks(S('experience')).map((b) => {
      const e = entry(b);
      return { role: e.h1, company: e.h2, location: '', start: e.start, end: e.end, bullets: e.rest.join('\n') };
    });
    out.education = blocks(S('education')).map((b) => {
      const e = entry(b);
      return { degree: e.h1, school: e.h2, location: '', start: e.start, end: e.end, notes: e.rest.join('\n') };
    });
    out.projects = blocks(S('projects')).map((b) => ({
      name: b[0],
      link: (b.join(' ').match(/https?:\/\/\S+/) || [''])[0],
      desc: b.slice(1).join(' ')
    }));
    out.certifications = blocks(S('certifications')).map((b) => ({
      name: b[0],
      issuer: b[1] && !/\d{4}/.test(b[1]) ? b[1] : '',
      year: (b.join(' ').match(/\b((?:19|20)\d{2})\b/) || [''])[0]
    }));
    out.languages = S('languages')
      .split(/\n|,|;|•/)
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => {
        const p = x.split(/\s*[-–—:|(]\s*/);
        return { lang: p[0].replace(/\)$/, ''), level: (p[1] || '').replace(/\)$/, '') };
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
