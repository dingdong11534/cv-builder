/* Data store, schema migration, escaping helpers, multi-CV persistence, and JSON import/export. */
(function (root) {
  'use strict';

  const CVB = (root.CVB = root.CVB || {});
  const LEGACY_KEY = 'cvb.cv.v1';
  const LIST_KEY = 'cvb.cvs.v1';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // Escape all user, imported, or AI-generated text before interpolating into HTML.
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));

  const uid = () => Math.random().toString(36).slice(2, 10);

  const fmtSize = (n) =>
    n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';

  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), 3400);
  }

  function safeHex(c, fallback = '#0f5c5c') {
    return /^#[0-9a-fA-F]{6}$/.test(String(c || '').trim()) ? String(c).trim() : fallback;
  }

  // Only allow safe raster data URLs for profile photos (blocks SVG/script/javascript URLs).
  function safePhoto(src) {
    const s = String(src || '').trim();
    return /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(s) ? s : '';
  }

  // Blend a hex color toward white so tinted backgrounds stay opaque and crisp in PDF print.
  function mixWhite(hex, weight) {
    const h = safeHex(hex).slice(1);
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const mix = (ch) => Math.round(255 * (1 - weight) + ch * weight);
    return (
      '#' +
      [mix(r), mix(g), mix(b)]
        .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
        .join('')
    );
  }

  const ACCENTS = ['#0f5c5c', '#1f3a8a', '#7a2e1f', '#3d4a2b', '#4b2e83', '#1d2a2a'];

  const FONT_STACKS = {
    sans: {
      label: 'Clean Sans',
      css: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    },
    humanist: {
      label: 'Humanist Sans',
      css: "'Segoe UI', Calibri, 'Helvetica Neue', Arial, sans-serif"
    },
    serif: {
      label: 'Classic Serif',
      css: "Georgia, 'Times New Roman', Times, serif"
    },
    editorial: {
      label: 'Editorial Serif',
      css: "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif"
    },
    mono: {
      label: 'Technical Mono',
      css: "ui-monospace, 'Cascadia Code', Menlo, Consolas, monospace"
    }
  };

  const VALID_FONT_SIZES = ['sm', 'md', 'lg'];
  const VALID_DENSITIES = ['compact', 'normal', 'relaxed'];
  const VALID_PAPERS = ['a4', 'letter'];
  const VALID_SIDES = ['auto', 'left', 'right'];

  function blankCV() {
    return {
      version: 2,
      personal: {
        name: '',
        title: '',
        email: '',
        phone: '',
        location: '',
        website: '',
        linkedin: '',
        photo: ''
      },
      summary: '',
      experience: [],
      education: [],
      skills: '',
      projects: [],
      certifications: [],
      languages: [],
      settings: {
        template: 'classic',
        accent: '#0f5c5c',
        font: 'sans',
        fontSize: 'md',
        density: 'normal',
        paperSize: 'a4',
        sidebarSide: 'auto'
      }
    };
  }

  const asStr = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));

  function strList(v) {
    if (Array.isArray(v)) return v.map((x) => asStr(x).trim()).filter(Boolean).join('\n');
    return asStr(v);
  }

  // Upgrade legacy cvb.cv.v1 payloads (or imported data) into the v2 shape without wiping fields.
  function migrateCV(raw) {
    const base = blankCV();
    if (!raw || typeof raw !== 'object') return base;

    const p = raw.personal && typeof raw.personal === 'object' ? raw.personal : {};
    const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};

    const exp = Array.isArray(raw.experience) ? raw.experience : [];
    const edu = Array.isArray(raw.education) ? raw.education : [];
    const proj = Array.isArray(raw.projects) ? raw.projects : [];
    const cert = Array.isArray(raw.certifications) ? raw.certifications : [];
    const lang = Array.isArray(raw.languages) ? raw.languages : [];

    const skillsVal = Array.isArray(raw.skills)
      ? raw.skills.map((x) => asStr(x).trim()).filter(Boolean).join(', ')
      : asStr(raw.skills);

    const tpl = asStr(s.template).trim() || base.settings.template;

    return {
      version: 2,
      personal: {
        name: asStr(p.name),
        title: asStr(p.title),
        email: asStr(p.email),
        phone: asStr(p.phone),
        location: asStr(p.location),
        website: asStr(p.website),
        linkedin: asStr(p.linkedin),
        photo: safePhoto(p.photo)
      },
      summary: asStr(raw.summary),
      experience: exp
        .filter((x) => x && typeof x === 'object')
        .map((x) => ({
          role: asStr(x.role),
          company: asStr(x.company),
          location: asStr(x.location),
          start: asStr(x.start),
          end: asStr(x.end),
          bullets: strList(x.bullets)
        })),
      education: edu
        .filter((x) => x && typeof x === 'object')
        .map((x) => ({
          degree: asStr(x.degree),
          school: asStr(x.school),
          location: asStr(x.location),
          start: asStr(x.start),
          end: asStr(x.end),
          notes: strList(x.notes)
        })),
      skills: skillsVal,
      projects: proj
        .filter((x) => x && typeof x === 'object')
        .map((x) => ({
          name: asStr(x.name),
          link: asStr(x.link),
          desc: asStr(x.desc)
        })),
      certifications: cert
        .filter((x) => x && typeof x === 'object')
        .map((x) => ({
          name: asStr(x.name),
          issuer: asStr(x.issuer),
          year: asStr(x.year)
        })),
      languages: lang
        .filter((x) => x && typeof x === 'object')
        .map((x) => ({
          lang: asStr(x.lang),
          level: asStr(x.level)
        })),
      settings: {
        template: tpl,
        accent: safeHex(s.accent, base.settings.accent),
        font: FONT_STACKS[s.font] ? s.font : base.settings.font,
        fontSize: VALID_FONT_SIZES.includes(s.fontSize) ? s.fontSize : base.settings.fontSize,
        density: VALID_DENSITIES.includes(s.density) ? s.density : base.settings.density,
        paperSize: VALID_PAPERS.includes(s.paperSize) ? s.paperSize : base.settings.paperSize,
        sidebarSide: VALID_SIDES.includes(s.sidebarSide) ? s.sidebarSide : base.settings.sidebarSide
      }
    };
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch (_e) {
      return fallback;
    }
  }

  function deriveName(cv, fallback = 'Untitled CV') {
    const n = (cv?.personal?.name || '').trim();
    const t = (cv?.personal?.title || '').trim();
    if (n && t) return `${n} — ${t}`;
    return n || t || fallback;
  }

  function loadStore() {
    const savedList = loadJSON(LIST_KEY, null);
    if (savedList && Array.isArray(savedList.items) && savedList.items.length) {
      const items = savedList.items.map((it) => ({
        id: asStr(it.id) || uid(),
        name: asStr(it.name) || 'My CV',
        updatedAt: Number(it.updatedAt) || Date.now(),
        cv: migrateCV(it.cv)
      }));
      const activeId = items.some((x) => x.id === savedList.activeId)
        ? savedList.activeId
        : items[0].id;
      return { activeId, items };
    }

    // Upgrade existing single-CV v1 storage into multi-CV workspace without wiping anything.
    const legacy = loadJSON(LEGACY_KEY, null);
    const migrated = migrateCV(legacy);
    const id = uid();
    const store = {
      activeId: id,
      items: [
        {
          id,
          name: deriveName(migrated, 'My CV'),
          updatedAt: Date.now(),
          cv: migrated
        }
      ]
    };
    return store;
  }

  let workspace = loadStore();

  function getActiveRecord() {
    return workspace.items.find((x) => x.id === workspace.activeId) || workspace.items[0];
  }

  function getCV() {
    return getActiveRecord().cv;
  }

  function saveStore() {
    const rec = getActiveRecord();
    if (rec) rec.updatedAt = Date.now();
    try {
      localStorage.setItem(LIST_KEY, JSON.stringify(workspace));
      if (rec) localStorage.setItem(LEGACY_KEY, JSON.stringify(rec.cv));
    } catch (_e) {
      toast('Storage is full. Your latest change may not be saved.');
    }
  }

  function setActiveCV(id) {
    if (!workspace.items.some((x) => x.id === id)) return false;
    workspace.activeId = id;
    saveStore();
    return true;
  }

  function createCVRecord(name, cvData) {
    const cv = migrateCV(cvData);
    const rec = {
      id: uid(),
      name: (name || '').trim() || deriveName(cv, `CV ${workspace.items.length + 1}`),
      updatedAt: Date.now(),
      cv
    };
    workspace.items.unshift(rec);
    workspace.activeId = rec.id;
    saveStore();
    return rec;
  }

  function duplicateActiveCV() {
    const cur = getActiveRecord();
    const copy = JSON.parse(JSON.stringify(cur.cv));
    return createCVRecord(`${cur.name} (Copy)`, copy);
  }

  function renameActiveCV(name) {
    const clean = asStr(name).trim();
    if (!clean) return false;
    getActiveRecord().name = clean;
    saveStore();
    return true;
  }

  function deleteCVRecord(id) {
    if (workspace.items.length <= 1) return false;
    workspace.items = workspace.items.filter((x) => x.id !== id);
    if (!workspace.items.some((x) => x.id === workspace.activeId)) {
      workspace.activeId = workspace.items[0].id;
    }
    saveStore();
    return true;
  }

  function replaceActiveCV(cvData, newName) {
    const rec = getActiveRecord();
    rec.cv = migrateCV(cvData);
    if (newName && asStr(newName).trim()) rec.name = asStr(newName).trim();
    saveStore();
    return rec;
  }

  const splitSkills = (cv) =>
    asStr(cv?.skills)
      .split(/[,;\n•|]+/)
      .map((x) => x.trim())
      .filter(Boolean);

  // Export native format (never includes AI config or keys).
  function exportNativeJSON() {
    const rec = getActiveRecord();
    return JSON.stringify(
      {
        format: 'cvb-resume-v2',
        exportedAt: new Date().toISOString(),
        name: rec.name,
        cv: migrateCV(rec.cv)
      },
      null,
      2
    );
  }

  // Export standard JSON Resume format (https://jsonresume.org/schema/).
  function exportJSONResume() {
    const cv = migrateCV(getCV());
    const p = cv.personal;
    const profiles = [];
    if (p.linkedin) {
      const url = /^https?:\/\//i.test(p.linkedin) ? p.linkedin : 'https://' + p.linkedin;
      profiles.push({ network: 'LinkedIn', username: p.linkedin, url });
    }
    const splitBullets = (t) =>
      asStr(t)
        .split('\n')
        .map((x) => x.replace(/^[-•*▪◦●]\s*/, '').trim())
        .filter(Boolean);

    return JSON.stringify(
      {
        $schema: 'https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json',
        basics: {
          name: p.name,
          label: p.title,
          email: p.email,
          phone: p.phone,
          url: p.website,
          summary: cv.summary,
          location: p.location ? { city: p.location } : undefined,
          profiles
        },
        work: cv.experience.map((e) => ({
          name: e.company,
          position: e.role,
          location: e.location,
          startDate: e.start,
          endDate: e.end,
          highlights: splitBullets(e.bullets)
        })),
        education: cv.education.map((e) => ({
          institution: e.school,
          area: e.degree,
          location: e.location,
          startDate: e.start,
          endDate: e.end,
          courses: splitBullets(e.notes)
        })),
        skills: splitSkills(cv).map((s) => ({ name: s })),
        projects: cv.projects.map((pr) => ({
          name: pr.name,
          url: pr.link,
          description: pr.desc
        })),
        certificates: cv.certifications.map((c) => ({
          name: c.name,
          issuer: c.issuer,
          date: c.year
        })),
        languages: cv.languages.map((l) => ({
          language: l.lang,
          fluency: l.level
        }))
      },
      null,
      2
    );
  }

  function fromJSONResume(doc) {
    const b = doc.basics && typeof doc.basics === 'object' ? doc.basics : {};
    const loc =
      b.location && typeof b.location === 'object'
        ? [b.location.city, b.location.region, b.location.countryCode].filter(Boolean).join(', ')
        : asStr(b.location);
    const profiles = Array.isArray(b.profiles) ? b.profiles : [];
    const li = profiles.find((pr) => /linkedin/i.test(asStr(pr?.network) + asStr(pr?.url)));
    const rawSkills = Array.isArray(doc.skills)
      ? doc.skills
          .flatMap((sk) => {
            if (typeof sk === 'string') return [sk];
            if (!sk || typeof sk !== 'object') return [];
            const kws = Array.isArray(sk.keywords) ? sk.keywords : [];
            return kws.length ? kws : [sk.name];
          })
          .map(asStr)
          .filter(Boolean)
          .join(', ')
      : '';

    return migrateCV({
      personal: {
        name: asStr(b.name),
        title: asStr(b.label),
        email: asStr(b.email),
        phone: asStr(b.phone),
        location: loc,
        website: asStr(b.url || b.website),
        linkedin: asStr(li?.url || li?.username),
        photo: safePhoto(b.image)
      },
      summary: asStr(b.summary),
      experience: (Array.isArray(doc.work) ? doc.work : []).map((w) => ({
        role: asStr(w?.position || w?.role),
        company: asStr(w?.name || w?.company),
        location: asStr(w?.location),
        start: asStr(w?.startDate),
        end: asStr(w?.endDate),
        bullets: Array.isArray(w?.highlights)
          ? w.highlights.join('\n')
          : asStr(w?.summary)
      })),
      education: (Array.isArray(doc.education) ? doc.education : []).map((ed) => ({
        degree: [asStr(ed?.studyType), asStr(ed?.area)].filter(Boolean).join(', ') || asStr(ed?.degree),
        school: asStr(ed?.institution || ed?.school),
        location: asStr(ed?.location),
        start: asStr(ed?.startDate),
        end: asStr(ed?.endDate),
        notes: Array.isArray(ed?.courses) ? ed.courses.join('\n') : asStr(ed?.notes)
      })),
      skills: rawSkills,
      projects: (Array.isArray(doc.projects) ? doc.projects : []).map((pr) => ({
        name: asStr(pr?.name),
        link: asStr(pr?.url || pr?.link),
        desc: asStr(pr?.description || pr?.summary || (Array.isArray(pr?.highlights) ? pr.highlights.join(' ') : ''))
      })),
      certifications: (Array.isArray(doc.certificates) ? doc.certificates : []).map((c) => ({
        name: asStr(c?.name),
        issuer: asStr(c?.issuer),
        year: asStr(c?.date || c?.year)
      })),
      languages: (Array.isArray(doc.languages) ? doc.languages : []).map((l) => ({
        lang: asStr(l?.language || l?.lang),
        level: asStr(l?.fluency || l?.level)
      }))
    });
  }

  function parseImportedJSON(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (_e) {
      throw new Error('File is not valid JSON.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('JSON root must be an object.');
    }
    if (parsed.format === 'cvb-resume-v2' || parsed.cv) {
      const cv = migrateCV(parsed.cv || parsed);
      return { name: asStr(parsed.name) || deriveName(cv), cv };
    }
    if (parsed.personal || parsed.experience || parsed.settings) {
      const cv = migrateCV(parsed);
      return { name: deriveName(cv), cv };
    }
    if (parsed.basics || parsed.work || parsed.education) {
      const cv = fromJSONResume(parsed);
      return { name: deriveName(cv), cv };
    }
    throw new Error('Unrecognized JSON resume format. Expected CV Builder JSON or JSON Resume.');
  }

  const SAMPLE = migrateCV({
    personal: {
      name: 'Aisha Verma',
      title: 'Product Designer',
      email: 'aisha.verma@example.com',
      phone: '+91 98765 43210',
      location: 'Lucknow, India',
      website: 'aishaverma.design',
      linkedin: 'linkedin.com/in/aishaverma',
      photo: ''
    },
    summary:
      'Product designer with six years of experience turning messy workflows into calm, measurable products for fintech and edtech teams. Known for research-led redesigns that make people faster.',
    experience: [
      {
        role: 'Senior Product Designer',
        company: 'Northwind Labs',
        location: 'Bengaluru',
        start: '2022',
        end: 'Present',
        bullets:
          'Led the redesign of a payments dashboard used by merchants every day\nReduced onboarding drop-off through usability testing and clearer copy\nMentored three junior designers and set up a shared component library'
      },
      {
        role: 'Product Designer',
        company: 'Learnly',
        location: 'Remote',
        start: '2019',
        end: '2022',
        bullets:
          'Designed the course-builder experience for educators\nRan regular user interviews that shaped the product roadmap'
      }
    ],
    education: [
      {
        degree: 'B.Des, Interaction Design',
        school: 'National Institute of Design',
        location: 'Ahmedabad',
        start: '2015',
        end: '2019',
        notes: ''
      }
    ],
    skills:
      'Figma, User research, Design systems, Prototyping, Data storytelling, Accessibility (WCAG)',
    projects: [
      {
        name: 'Open Budget Kit',
        link: '',
        desc: 'A free Figma kit for personal finance apps.'
      }
    ],
    certifications: [{ name: 'UX Design Certificate', issuer: 'Google', year: '2020' }],
    languages: [
      { lang: 'English', level: 'Fluent' },
      { lang: 'Hindi', level: 'Native' }
    ],
    settings: { template: 'classic', accent: '#0f5c5c' }
  });

  CVB.$ = $;
  CVB.$$ = $$;
  CVB.esc = esc;
  CVB.uid = uid;
  CVB.fmtSize = fmtSize;
  CVB.toast = toast;
  CVB.safeHex = safeHex;
  CVB.safePhoto = safePhoto;
  CVB.mixWhite = mixWhite;
  CVB.ACCENTS = ACCENTS;
  CVB.FONT_STACKS = FONT_STACKS;
  CVB.SAMPLE = SAMPLE;
  CVB.store = {
    blankCV,
    migrateCV,
    getWorkspace: () => workspace,
    getActiveRecord,
    getCV,
    saveStore,
    setActiveCV,
    createCVRecord,
    duplicateActiveCV,
    renameActiveCV,
    deleteCVRecord,
    replaceActiveCV,
    splitSkills,
    deriveName,
    exportNativeJSON,
    exportJSONResume,
    parseImportedJSON
  };
})(window);
