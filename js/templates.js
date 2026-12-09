/* Template registry, design token calculation, HTML rendering, and PDF/print pipeline. */
(function (root) {
  'use strict';

  const CVB = (root.CVB = root.CVB || {});

  const PAPER_SIZES = {
    a4: { label: 'A4', cssSize: 'A4', widthPx: 794, heightPx: 1123 },
    letter: { label: 'Letter', cssSize: 'letter', widthPx: 816, heightPx: 1056 }
  };

  const FONT_SIZES = {
    sm: { label: 'Small', px: '11.5px', h1Scale: '0.9' },
    md: { label: 'Medium', px: '13px', h1Scale: '1' },
    lg: { label: 'Large', px: '14.5px', h1Scale: '1.08' }
  };

  const DENSITIES = {
    compact: {
      label: 'Compact',
      padY: '34px',
      padX: '42px',
      sidePadY: '30px',
      sidePadX: '20px',
      secGap: '13px',
      entryGap: '8px',
      lh: '1.38'
    },
    normal: {
      label: 'Normal',
      padY: '48px',
      padX: '54px',
      sidePadY: '42px',
      sidePadX: '24px',
      secGap: '19px',
      entryGap: '12px',
      lh: '1.5'
    },
    relaxed: {
      label: 'Relaxed',
      padY: '58px',
      padX: '62px',
      sidePadY: '52px',
      sidePadX: '28px',
      secGap: '24px',
      entryGap: '16px',
      lh: '1.62'
    }
  };

  function buildHelpers(cv) {
    const { esc, safePhoto, store } = CVB;
    const p = cv.personal || {};
    const sk = store.splitSkills(cv);

    const contact = [p.email, p.phone, p.location, p.website, p.linkedin]
      .filter((x) => x && String(x).trim())
      .map((x) => esc(String(x).trim()));

    const linesOf = (t) =>
      String(t || '')
        .split('\n')
        .map((x) => x.replace(/^[-•*▪◦●]\s*/, '').trim())
        .filter(Boolean);

    const ul = (t) => {
      const bs = linesOf(t);
      return bs.length ? `<ul>${bs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    };

    const dates = (a, b) =>
      [a, b]
        .map((x) => String(x || '').trim())
        .filter(Boolean)
        .map(esc)
        .join(' – ');

    const H = (title, body, cls = '') =>
      body
        ? `<section class="sec-blk ${cls}"><h2>${esc(title)}</h2><div class="sb">${body}</div></section>`
        : '';

    const experienceHtml = cv.experience
      .filter((e) => e.role || e.company)
      .map(
        (e) =>
          `<div class="entry"><div class="eh"><div><b>${esc(e.role)}</b>${
            e.company ? `<span class="co"> · ${esc(e.company)}</span>` : ''
          }</div><div class="when">${dates(e.start, e.end)}</div></div>${
            e.location ? `<div class="sub">${esc(e.location)}</div>` : ''
          }${ul(e.bullets)}</div>`
      )
      .join('');

    const educationHtml = cv.education
      .filter((e) => e.degree || e.school)
      .map(
        (e) =>
          `<div class="entry"><div class="eh"><div><b>${esc(e.degree)}</b>${
            e.school ? `<span class="co"> · ${esc(e.school)}</span>` : ''
          }</div><div class="when">${dates(e.start, e.end)}</div></div>${
            e.location ? `<div class="sub">${esc(e.location)}</div>` : ''
          }${ul(e.notes)}</div>`
      )
      .join('');

    const projectsHtml = cv.projects
      .filter((e) => e.name)
      .map(
        (e) =>
          `<div class="entry"><div class="eh"><b>${esc(e.name)}</b>${
            e.link ? `<span class="when">${esc(e.link)}</span>` : ''
          }</div>${e.desc ? `<p>${esc(e.desc)}</p>` : ''}</div>`
      )
      .join('');

    const certsHtml = cv.certifications
      .filter((e) => e.name)
      .map(
        (e) =>
          `<div class="entry"><div class="eh"><div><b>${esc(e.name)}</b>${
            e.issuer ? `<span class="co"> · ${esc(e.issuer)}</span>` : ''
          }</div><div class="when">${esc(e.year)}</div></div></div>`
      )
      .join('');

    const langsHtml = cv.languages
      .filter((e) => e.lang)
      .map(
        (e) =>
          `<div class="lang"><b>${esc(e.lang)}</b>${
            e.level ? ` <span>${esc(e.level)}</span>` : ''
          }</div>`
      )
      .join('');

    const chipsHtml = sk.length
      ? `<p class="chips">${sk.map((x) => `<span>${esc(x)}</span>`).join('')}</p>`
      : '';

    const skillColsHtml = sk.length
      ? `<ul class="skill-cols">${sk.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`
      : '';

    const S = {
      summary: H(
        'Profile',
        cv.summary.trim() ? `<p class="sum-p">${esc(cv.summary)}</p>` : '',
        'sec-summary'
      ),
      experience: H('Experience', experienceHtml, 'sec-exp'),
      education: H('Education', educationHtml, 'sec-edu'),
      skills: H('Skills', chipsHtml, 'sec-skills'),
      skillsGrid: H('Skills', skillColsHtml, 'sec-skills'),
      projects: H('Projects', projectsHtml, 'sec-proj'),
      certifications: H('Certifications', certsHtml, 'sec-cert'),
      languages: H('Languages', langsHtml, 'sec-lang')
    };

    const name = esc(p.name) || 'Your name';
    const title = p.title ? `<div class="ttl">${esc(p.title)}</div>` : '';
    const photoSrc = safePhoto(p.photo);
    const photo = photoSrc ? `<img class="photo" src="${esc(photoSrc)}" alt="">` : '';

    return { S, contact, name, title, photo, sk };
  }

  // Template registry: add a new object + matching .t-<id> rules in #paper-css.
  const TEMPLATES = [
    {
      id: 'classic',
      name: 'Classic',
      columns: 1,
      atsSafe: true,
      hasSidebar: false,
      defaultSide: 'left',
      bleed: false,
      desc: 'Traditional centered header with serif title and clean rules.',
      render: (_cv, { S, contact, name, title, photo }) => {
        const main = ['summary', 'experience', 'education', 'skills', 'projects', 'certifications', 'languages']
          .map((k) => S[k])
          .join('');
        return `<header class="c-head">${photo}<h1>${name}</h1>${title}${
          contact.length ? `<div class="c-contact">${contact.join('  ·  ')}</div>` : ''
        }</header>${main}`;
      }
    },
    {
      id: 'modern',
      name: 'Modern',
      columns: 2,
      atsSafe: false,
      hasSidebar: true,
      defaultSide: 'left',
      bleed: 'side',
      desc: 'Full-height accent sidebar paired with an open main column.',
      render: (_cv, { S, contact, name, title, photo }) => {
        // Note: .paper.t-modern itself holds the CSS Grid, avoiding nested .t-modern.
        const contactHtml = contact.length
          ? `<div class="side-contact">${contact.map((c) => `<div>${c}</div>`).join('')}</div>`
          : '';
        return `<aside class="m-side">${photo}${contactHtml}${S.skills}${S.languages}${S.certifications}</aside>
          <main class="m-main"><header><h1>${name}</h1>${title}</header>${S.summary}${S.experience}${S.education}${S.projects}</main>`;
      }
    },
    {
      id: 'minimal',
      name: 'Minimal',
      columns: 1,
      atsSafe: true,
      hasSidebar: false,
      defaultSide: 'left',
      bleed: false,
      desc: 'Left section label rail with crisp horizontal dividers.',
      render: (_cv, { S, contact, name, title }) => {
        const main = ['summary', 'experience', 'education', 'skills', 'projects', 'certifications', 'languages']
          .map((k) => S[k])
          .join('');
        return `<header class="mn-head"><h1>${name}</h1>${title}${
          contact.length ? `<div class="c-contact">${contact.join('   /   ')}</div>` : ''
        }</header>${main}`;
      }
    },
    {
      id: 'atelier',
      name: 'Atelier',
      columns: 1,
      atsSafe: true,
      hasSidebar: false,
      defaultSide: 'left',
      bleed: false,
      desc: 'Editorial single-column with side-by-side photo header and structured skills grid.',
      render: (_cv, { S, contact, name, title, photo }) => {
        const main = ['summary', 'experience', 'projects', 'education', 'skillsGrid', 'certifications', 'languages']
          .map((k) => S[k])
          .join('');
        return `<header class="at-head">${photo}<div class="at-meta"><h1>${name}</h1>${title}${
          contact.length
            ? `<div class="at-contact">${contact.map((c) => `<span>${c}</span>`).join('')}</div>`
            : ''
        }</div></header>${main}`;
      }
    },
    {
      id: 'heritage',
      name: 'Heritage',
      columns: 1,
      atsSafe: true,
      hasSidebar: false,
      defaultSide: 'left',
      bleed: false,
      desc: 'Minimal serif layout with centered accented section bands.',
      render: (_cv, { S, contact, name, title, photo }) => {
        const main = ['summary', 'experience', 'projects', 'education', 'skillsGrid', 'certifications', 'languages']
          .map((k) => S[k])
          .join('');
        return `<header class="hr-head">${photo}<h1>${name}</h1>${title}${
          contact.length ? `<div class="c-contact">${contact.join('  ·  ')}</div>` : ''
        }</header>${main}`;
      }
    },
    {
      id: 'ribbon',
      name: 'Ribbon',
      columns: 2,
      atsSafe: false,
      hasSidebar: true,
      defaultSide: 'left',
      bleed: false,
      desc: 'Bold rounded accent header banner paired with a two-column body.',
      render: (_cv, { S, contact, name, title, photo }) => {
        const contactHtml = contact.length
          ? `<div class="rb-contact">${contact.map((c) => `<span>${c}</span>`).join('')}</div>`
          : '';
        return `<div class="rb-top">
            <div class="rb-photo">${photo || '<div class="rb-monogram"></div>'}</div>
            <header class="rb-banner"><h1>${name}</h1>${title}${contactHtml}</header>
          </div>
          <div class="rb-grid">
            <aside class="rb-side">${S.skills}${S.education}${S.certifications}${S.languages}</aside>
            <main class="rb-main">${S.summary}${S.experience}${S.projects}</main>
          </div>`;
      }
    },
    {
      id: 'studio',
      name: 'Studio',
      columns: 2,
      atsSafe: false,
      hasSidebar: true,
      defaultSide: 'left',
      bleed: 'side-soft',
      desc: 'Solid accent identity card over a soft-tinted full-height sidebar.',
      render: (_cv, { S, contact, name, title, photo }) => {
        const contactHtml = contact.length
          ? `<div class="side-contact">${contact.map((c) => `<div>${c}</div>`).join('')}</div>`
          : '';
        return `<aside class="st-side">
            <div class="st-card">${photo}<h1>${name}</h1>${title}${contactHtml}</div>
            <div class="st-side-body">${S.skills}${S.education}${S.certifications}${S.languages}</div>
          </aside>
          <main class="st-main">${
            S.summary ? `<div class="st-sum">${S.summary}</div>` : ''
          }${S.experience}${S.projects}</main>`;
      }
    },
    {
      id: 'horizon',
      name: 'Horizon',
      columns: 2,
      atsSafe: false,
      hasSidebar: true,
      defaultSide: 'right',
      bleed: false,
      desc: 'Soft-tinted top summary band, contact strip, and default right sidebar.',
      render: (_cv, { S, contact, name, title, photo }) => {
        const contactStrip = contact.length
          ? `<div class="hz-bar">${contact.map((c) => `<span>${c}</span>`).join('')}</div>`
          : '';
        return `<header class="hz-hero">
            ${photo}
            <div class="hz-intro"><h1>${name}</h1>${title}${S.summary}</div>
          </header>
          ${contactStrip}
          <div class="hz-grid">
            <main class="hz-main">${S.experience}${S.projects}</main>
            <aside class="hz-side">${S.skills}${S.education}${S.certifications}${S.languages}</aside>
          </div>`;
      }
    },
    {
      id: 'compact',
      name: 'Compact',
      columns: 2,
      atsSafe: false,
      hasSidebar: true,
      defaultSide: 'right',
      bleed: false,
      desc: 'High-density executive two-column split designed to fit more on one page.',
      render: (_cv, { S, contact, name, title, photo }) => {
        return `<header class="cp-head">
            <div class="cp-id">${photo}<div><h1>${name}</h1>${title}</div></div>
            ${
              contact.length
                ? `<div class="cp-contact">${contact.map((c) => `<div>${c}</div>`).join('')}</div>`
                : ''
            }
          </header>
          <div class="cp-grid">
            <main class="cp-main">${S.summary}${S.experience}${S.projects}</main>
            <aside class="cp-side">${S.skills}${S.education}${S.certifications}${S.languages}</aside>
          </div>`;
      }
    }
  ];

  function getTemplate(id) {
    return TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];
  }

  function resolveSidebarSide(tpl, settings) {
    if (!tpl.hasSidebar) return 'left';
    if (settings.sidebarSide === 'left' || settings.sidebarSide === 'right') {
      return settings.sidebarSide;
    }
    return tpl.defaultSide || 'left';
  }

  function computePaperVars(cv) {
    const { safeHex, mixWhite, FONT_STACKS } = CVB;
    const s = (cv && cv.settings) || {};
    const tpl = getTemplate(s.template);
    const accent = safeHex(s.accent, '#0f5c5c');
    const soft = mixWhite(accent, 0.1);
    const mid = mixWhite(accent, 0.18);
    const font = (FONT_STACKS[s.font] || FONT_STACKS.sans).css;
    const fs = FONT_SIZES[s.fontSize] || FONT_SIZES.md;
    const den = DENSITIES[s.density] || DENSITIES.normal;
    const paper = PAPER_SIZES[s.paperSize] || PAPER_SIZES.a4;
    const side = resolveSidebarSide(tpl, s);
    const sideWidth = tpl.id === 'modern' ? '245px' : tpl.id === 'studio' ? '250px' : '228px';
    const sideBg = tpl.id === 'studio' ? soft : tpl.id === 'modern' ? accent : '#ffffff';

    const style = [
      `--A:${accent}`,
      `--A-soft:${soft}`,
      `--A-mid:${mid}`,
      `--font:${font}`,
      `--fs:${fs.px}`,
      `--h1-scale:${fs.h1Scale}`,
      `--lh:${den.lh}`,
      `--pad-y:${den.padY}`,
      `--pad-x:${den.padX}`,
      `--side-pad-y:${den.sidePadY}`,
      `--side-pad-x:${den.sidePadX}`,
      `--sec-gap:${den.secGap}`,
      `--entry-gap:${den.entryGap}`,
      `--page-w:${paper.widthPx}px`,
      `--page-h:${paper.heightPx}px`,
      `--side-w:${sideWidth}`,
      `--side-bg:${sideBg}`
    ].join(';');

    return { tpl, paper, side, style };
  }

  function paperHTML(cv) {
    const helpers = buildHelpers(cv);
    const { tpl, side, style } = computePaperVars(cv);
    const body = tpl.render(cv, helpers);
    const bleedCls = tpl.bleed ? `has-bleed bleed-${tpl.bleed}` : '';
    return `<div class="paper t-${tpl.id} side-${side} ${bleedCls}" id="paper" style="${CVB.esc(style)}">${body}</div>`;
  }

  // Render an isolated popup document with print-exact backgrounds, paper size, and multi-page support.
  function buildPrintDocument(cv) {
    const { esc, $ } = CVB;
    const css = ($('#paper-css') && $('#paper-css').textContent) || '';
    const { tpl, paper, side, style } = computePaperVars(cv);
    const isBleedSide = tpl.bleed === 'side' || tpl.bleed === 'side-soft';
    const title = esc((cv.personal && cv.personal.name) || 'CV');
    const html = paperHTML(cv);

    const pageRules = isBleedSide
      ? `@page { size: ${paper.cssSize}; margin: 0; }
         html, body { margin: 0; padding: 0; background: #fff; }
         .paper { width: 100% !important; min-height: 0 !important; box-shadow: none !important; zoom: 1 !important; margin: 0 !important; background: transparent !important; }
         .m-side, .st-side { background: transparent !important; padding-top: 0 !important; }
         .m-main, .st-main { padding-top: 0 !important; padding-bottom: 0 !important; }
         .st-card, .st-sum { margin-top: 0 !important; }
         .print-side-bg { position: fixed; top: 0; bottom: 0; ${side}: 0; width: var(--side-w); background: var(--side-bg); z-index: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
         .print-frame { width: 100%; border-collapse: collapse; position: relative; z-index: 1; }
         .print-frame > thead > tr > td, .print-frame > tfoot > tr > td { height: 11mm; padding: 0; }
         .print-frame > tbody > tr > td { padding: 0; vertical-align: top; }`
      : `@page { size: ${paper.cssSize}; margin: 12mm 13mm; }
         html, body { margin: 0; padding: 0; background: #fff; }
         .paper { width: 100% !important; min-height: 0 !important; padding: 0 !important; box-shadow: none !important; zoom: 1 !important; margin: 0 !important; }`;

    const bodyMarkup = isBleedSide
      ? `<div class="print-side-bg" style="${CVB.esc(style)}" aria-hidden="true"></div>
         <table class="print-frame" role="presentation">
           <thead><tr><td></td></tr></thead>
           <tfoot><tr><td></td></tr></tfoot>
           <tbody><tr><td>${html}</td></tr></tbody>
         </table>`
      : html;

    return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${css}
      *, *::before, *::after { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      @media print { ${pageRules} }
      @media screen {
        html, body { margin: 0; background: #fff; }
        .paper { box-shadow: none; zoom: 1; margin: 0 auto; }
        .print-side-bg, .print-frame > thead, .print-frame > tfoot { display: none; }
        .print-frame { width: 100%; border-collapse: collapse; }
        .print-frame > tbody > tr > td { padding: 0; }
      }
    </style></head><body>${bodyMarkup}</body></html>`;
  }

  function waitForAssets(win) {
    const fontsReady = win.document.fonts ? win.document.fonts.ready.catch(() => {}) : Promise.resolve();
    const imgs = [...win.document.images];
    const imgPromises = imgs.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise((res) => {
            img.addEventListener('load', res, { once: true });
            img.addEventListener('error', res, { once: true });
          })
    );
    const timeout = new Promise((res) => setTimeout(res, 1200));
    return Promise.race([Promise.all([fontsReady, ...imgPromises]), timeout]);
  }

  function printCV(cv) {
    const w = window.open('', '_blank');
    if (!w) {
      CVB.toast('Allow pop-ups for this page to print or save as PDF.');
      return;
    }
    w.document.open();
    w.document.write(buildPrintDocument(cv));
    w.document.close();
    waitForAssets(w).then(() => {
      setTimeout(() => {
        try {
          w.focus();
          w.print();
        } catch (_e) {
          /* ignore if popup closed early */
        }
      }, 120);
    });
  }

  CVB.templates = {
    TEMPLATES,
    PAPER_SIZES,
    FONT_SIZES,
    DENSITIES,
    getTemplate,
    resolveSidebarSide,
    computePaperVars,
    paperHTML,
    buildPrintDocument,
    printCV
  };
})(window);
