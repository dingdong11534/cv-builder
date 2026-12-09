/* Browser-only Groq BYOK client, live model discovery, key isolation, and callLLM wrapper. */
(function (root) {
  'use strict';

  const CVB = (root.CVB = root.CVB || {});
  const CONFIG_KEY = 'cvb.ai.config.v1';
  const SECRET_KEY = 'cvb.ai.key.v1';

  const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
  const DEFAULT_MODEL = 'openai/gpt-oss-120b';
  const GROQ_MODELS = [
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
    'llama-3.1-8b-instant',
    'qwen/qwen3-32b'
  ];

  // Upgrade legacy multi-provider or retired default models cleanly.
  function normalizeModel(rawModel, rawProvider) {
    const m = typeof rawModel === 'string' ? rawModel.trim() : '';
    if (!m) return DEFAULT_MODEL;
    if (
      (rawProvider && rawProvider !== 'groq' && /^(gpt-4o|claude-|gemini-|qwen2\.5)/.test(m)) ||
      m === 'llama-3.3-70b-versatile'
    ) {
      return DEFAULT_MODEL;
    }
    return m;
  }

  function loadConfig() {
    const def = { model: DEFAULT_MODEL, rememberKey: false };
    try {
      const raw = JSON.parse(localStorage.getItem(CONFIG_KEY));
      if (!raw || typeof raw !== 'object') return def;
      return {
        model: normalizeModel(raw.model, raw.provider),
        rememberKey: Boolean(raw.rememberKey)
      };
    } catch (_e) {
      return def;
    }
  }

  function loadKey(rememberKey) {
    try {
      const s = sessionStorage.getItem(SECRET_KEY);
      if (s) return s;
      if (rememberKey) {
        const l = localStorage.getItem(SECRET_KEY);
        if (l) {
          sessionStorage.setItem(SECRET_KEY, l);
          return l;
        }
      }
    } catch (_e) {
      /* ignore storage errors */
    }
    return '';
  }

  let config = loadConfig();
  let apiKey = loadKey(config.rememberKey);

  function saveConfig(next) {
    const model = String(next.model || '').trim() || DEFAULT_MODEL;
    const rememberKey = Boolean(next.rememberKey);
    const key = typeof next.apiKey === 'string' ? next.apiKey.trim() : apiKey;

    config = { model, rememberKey };
    apiKey = key;

    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
      if (key) sessionStorage.setItem(SECRET_KEY, key);
      else sessionStorage.removeItem(SECRET_KEY);

      if (rememberKey && key) localStorage.setItem(SECRET_KEY, key);
      else localStorage.removeItem(SECRET_KEY);
    } catch (_e) {
      CVB.toast('Could not persist AI settings in browser storage.');
    }
  }

  function clearKey() {
    apiKey = '';
    try {
      sessionStorage.removeItem(SECRET_KEY);
      localStorage.removeItem(SECRET_KEY);
    } catch (_e) {
      /* ignore */
    }
  }

  function getSettings() {
    return {
      provider: 'groq',
      baseUrl: GROQ_BASE_URL,
      ...config,
      apiKey
    };
  }

  function isConfigured() {
    return Boolean(apiKey && config.model);
  }

  function missingHint() {
    if (!apiKey) return 'Add your Groq API key in AI Settings to enable AI actions.';
    if (!config.model) return 'Select or enter a Groq model in AI Settings.';
    return '';
  }

  function parseJsonResponse(text) {
    const raw = String(text || '').trim();
    if (!raw) throw new Error('EMPTY_JSON');
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced ? fenced[1].trim() : raw;
    try {
      return JSON.parse(candidate);
    } catch (_e) {
      const start = candidate.indexOf('{');
      const end = candidate.lastIndexOf('}');
      if (start >= 0 && end > start) {
        return JSON.parse(candidate.slice(start, end + 1));
      }
      throw _e;
    }
  }

  function mapHttpError(status, detail) {
    if (status === 401 || status === 403) {
      return new Error(
        `Authentication failed (${status}). Check that your Groq API key (gsk_...) is valid.`
      );
    }
    if (status === 404) {
      return new Error(
        `Model "${config.model}" is unavailable on your Groq key (404). Click "Test connection" in AI Settings to auto-select an active model.`
      );
    }
    if (status === 429) {
      return new Error('Groq rate limit reached (429). Wait a few seconds and try again.');
    }
    return new Error(`Groq error (${status})${detail ? `: ${detail.slice(0, 160)}` : ''}`);
  }

  async function requestJson(url, method, headers, body, signal) {
    let res;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal
      });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        const abortErr = new Error('Request cancelled.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      throw new Error(
        'Network or CORS request failed while contacting Groq. Check your internet connection.'
      );
    }

    if (!res.ok) {
      let detail = '';
      try {
        const txt = await res.text();
        try {
          const parsed = JSON.parse(txt);
          detail = parsed?.error?.message || parsed?.message || txt;
        } catch (_e) {
          detail = txt;
        }
      } catch (_e) {
        /* ignore */
      }
      const err = mapHttpError(res.status, detail);
      err.status = res.status;
      err.detail = detail;
      throw err;
    }

    return res.json();
  }

  async function fetchModels(signal) {
    if (!apiKey) throw new Error(missingHint());
    const data = await requestJson(
      `${GROQ_BASE_URL}/models`,
      'GET',
      { Authorization: `Bearer ${apiKey}` },
      null,
      signal
    );
    const items = Array.isArray(data?.data) ? data.data : [];
    return items
      .filter((m) => m && m.active !== false && typeof m.id === 'string')
      .map((m) => m.id)
      .filter((id) => !/whisper|guard|orpheus|playai|tts|stt|safeguard|prompt-guard/i.test(id));
  }

  // Unified callLLM targeting Groq's OpenAI-compatible chat completions endpoint.
  async function callLLM({ system, user, json = false, signal }) {
    if (!isConfigured()) {
      throw new Error(missingHint() || 'Groq API key is not configured.');
    }

    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    };
    const endpoint = `${GROQ_BASE_URL}/chat/completions`;
    const payload = {
      model: config.model,
      temperature: json ? 0.2 : 0.4,
      messages: [
        ...(system ? [{ role: 'system', content: system }] : []),
        { role: 'user', content: user || '' }
      ]
    };
    if (json) payload.response_format = { type: 'json_object' };

    let data;
    try {
      data = await requestJson(endpoint, 'POST', headers, payload, signal);
    } catch (err) {
      if (json && err.status === 400 && /response_format|json_object/i.test(err.detail || '')) {
        delete payload.response_format;
        data = await requestJson(endpoint, 'POST', headers, payload, signal);
      } else {
        throw err;
      }
    }

    const msg = data?.choices?.[0]?.message?.content;
    const textOut = Array.isArray(msg)
      ? msg.map((part) => part?.text || '').join('\n').trim()
      : String(msg || '').trim();

    if (!json) return textOut;

    try {
      return parseJsonResponse(textOut);
    } catch (_e) {
      throw new Error('Model returned invalid JSON. Try again or pick another Groq model.');
    }
  }

  // Validate key, discover active chat models on the user's Groq account, and ping completion.
  async function testConnection(signal) {
    const t0 = performance.now();
    let models = [];
    try {
      models = await fetchModels(signal);
    } catch (err) {
      if (err && (err.status === 401 || err.status === 403 || err.name === 'AbortError')) throw err;
    }

    if (models.length && !models.includes(config.model)) {
      const preferred = GROQ_MODELS.find((m) => models.includes(m)) || models[0];
      saveConfig({ model: preferred, apiKey, rememberKey: config.rememberKey });
    }

    const res = await callLLM({
      system: 'Reply strictly with JSON: {"ok": true}',
      user: 'Ping',
      json: true,
      signal
    });
    const ms = Math.round(performance.now() - t0);
    if (!res || typeof res !== 'object') {
      throw new Error('Unexpected response from Groq.');
    }
    return { ms, model: config.model, models };
  }

  CVB.aiClient = {
    GROQ_BASE_URL,
    DEFAULT_MODEL,
    GROQ_MODELS,
    getSettings,
    saveConfig,
    clearKey,
    isConfigured,
    missingHint,
    fetchModels,
    callLLM,
    testConnection
  };
})(window);
