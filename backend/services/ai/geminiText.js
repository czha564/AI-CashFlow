require('dotenv').config();

function getEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env: ${name}`);
  return v;
}

function getOptionalEnv(name, fallback = undefined) {
  const v = process.env[name];
  if (v == null || String(v).trim() === '') return fallback;
  return String(v).trim();
}

function normalizeModelName(model) {
  const m = String(model || '').trim();
  // allow user to pass "models/xxx" (common in docs)
  return m.startsWith('models/') ? m.slice('models/'.length) : m;
}

function expandModelAliases(model) {
  const m = normalizeModelName(model);
  if (!m) return [];
  // Some accounts/APIs don't recognize "-latest" aliases; try both.
  if (m.endsWith('-latest')) {
    return Array.from(new Set([m, m.slice(0, -'-latest'.length)]));
  }
  return [m];
}

function asString(x) {
  if (x == null) return '';
  return String(x);
}

function extractGeminiText(json) {
  const parts = json?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('').trim();
}

function normalizeGeminiError(err) {
  const msg = err?.message ? String(err.message) : String(err);
  const e = new Error(msg);
  const status = err?.statusCode || err?.status || err?.response?.status;

  if (status) e.statusCode = status;
  if (status === 429 || /too many requests|rate limit/i.test(msg)) {
    e.code = 'GEMINI_RATE_LIMIT';
    e.statusCode = 429;
  } else if (status && status >= 400 && status < 500) {
    e.code = 'GEMINI_BAD_REQUEST';
    e.statusCode = status;
  } else {
    e.code = 'GEMINI_FAILED';
    e.statusCode = status || 503;
  }
  return e;
}

// Cache listModels results to avoid extra latency/cost
const _modelsCache = new Map(); // key: version -> { at:number, models:string[] }
const MODELS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

async function listModels(version, apiKey) {
  const cached = _modelsCache.get(version);
  if (cached && Date.now() - cached.at < MODELS_CACHE_TTL_MS) return cached.models;

  const url = `https://generativelanguage.googleapis.com/${encodeURIComponent(
    version
  )}/models?key=${encodeURIComponent(apiKey)}`;

  let res;
  let json;
  try {
    res = await fetch(url, { method: 'GET' });
    json = await res.json().catch(() => null);
  } catch (err) {
    // If listModels fails, just return empty so caller can continue with fallbacks.
    return [];
  }

  if (!res?.ok) return [];

  const models = (json?.models || [])
    .filter((m) => Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => normalizeModelName(m?.name))
    .filter(Boolean);

  _modelsCache.set(version, { at: Date.now(), models });
  return models;
}

async function geminiGenerateContent({
  model,
  contents,
  systemInstruction,
  temperature = 0.2,
  maxTokens = 1024
}) {
  const apiKey = getEnv('GEMINI_API_KEY');
  const preferredModelRaw = model || process.env.GEMINI_TEXT_MODEL || 'gemini-1.5-flash';
  const preferredModels = expandModelAliases(preferredModelRaw);
  const preferredVersion = getOptionalEnv('GEMINI_API_VERSION', 'v1');

  const fallbackModelsEnv = getOptionalEnv(
    'GEMINI_FALLBACK_MODELS',
    // keep it conservative: try flash-latest first, then stable names
    'gemini-1.5-flash,gemini-1.5-pro'
  );
  const fallbackModels = fallbackModelsEnv
    .split(',')
    .flatMap((s) => expandModelAliases(s))
    .map((s) => s.trim())
    .filter(Boolean);

  const modelsToTry = Array.from(new Set([...preferredModels, ...fallbackModels]));
  // v1 is the recommended stable endpoint; some accounts/aliases still work in v1beta
  const versionsToTry = Array.from(
    new Set([preferredVersion, preferredVersion === 'v1' ? 'v1beta' : 'v1'])
  );

  const baseBody = {
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens
    }
  };

  function buildBodyForVersion(v) {
    // NOTE:
    // - Some deployments of v1 reject "systemInstruction" (Unknown name).
    // - v1beta generally supports it.
    // To keep compatibility, for v1 we fold the system instruction into contents.
    if (v === 'v1') {
      const sys = systemInstruction ? asString(systemInstruction).trim() : '';
      const effectiveContents = sys
        ? [
            { role: 'user', parts: [{ text: `SYSTEM:\n${sys}` }] },
            ...(contents || [])
          ]
        : contents || [];
      return {
        ...baseBody,
        contents: effectiveContents
      };
    }

    // v1beta
    const body = {
      ...baseBody,
      contents: contents || []
    };
    if (systemInstruction) {
      body.systemInstruction = { parts: [{ text: asString(systemInstruction) }] };
    }
    return body;
  }

  async function tryGenerate(v, m) {
    const url = `https://generativelanguage.googleapis.com/${encodeURIComponent(v)}/models/${encodeURIComponent(
      m
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    let res;
    let json;
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildBodyForVersion(v))
    });
    json = await res.json().catch(() => null);
    return { res, json };
  }

  let lastErr = null;
  let onlyNotFoundOrUnsupported = true;

  // 1) Try preferred + fallback list
  for (const v of versionsToTry) {
    for (const m of modelsToTry) {
      let res, json;
      try {
        ({ res, json } = await tryGenerate(v, m));
      } catch (err) {
        lastErr = err;
        continue;
      }

      if (res?.ok) return json;

      const msg = json?.error?.message
        ? String(json.error.message)
        : `${res?.status} ${res?.statusText || ''}`.trim();
      const status = res?.status;
      const shouldRetryModel =
        status === 404 ||
        /not found/i.test(msg) ||
        /not supported/i.test(msg) ||
        /method.*not.*supported/i.test(msg);

      if (!shouldRetryModel) onlyNotFoundOrUnsupported = false;

      const err = new Error(`Gemini API error (v=${v}, model=${m}): HTTP ${status} - ${msg}`);
      err.statusCode = status;
      err.response = { status, data: json };
      lastErr = err;

      if (!shouldRetryModel) {
        throw normalizeGeminiError(err);
      }
    }
  }

  // 2) If everything looked like "model not found / method not supported", dynamically list models and retry
  if (onlyNotFoundOrUnsupported) {
    for (const v of versionsToTry) {
      const available = await listModels(v, apiKey);
      for (const m of available) {
        // Skip models we already tried to avoid loops
        if (modelsToTry.includes(m)) continue;
        let res, json;
        try {
          ({ res, json } = await tryGenerate(v, m));
        } catch (err) {
          lastErr = err;
          continue;
        }
        if (res?.ok) return json;

        const msg = json?.error?.message
          ? String(json.error.message)
          : `${res?.status} ${res?.statusText || ''}`.trim();
        const status = res?.status;
        const err = new Error(`Gemini API error (v=${v}, model=${m}): HTTP ${status} - ${msg}`);
        err.statusCode = status;
        err.response = { status, data: json };
        lastErr = err;
      }
    }
  }

  throw normalizeGeminiError(lastErr || new Error('Gemini API call failed'));
}

/**
 * 纯文本单轮：传入 prompt -> 返回纯文本
 */
async function geminiConverseText({
  prompt,
  model,
  temperature = 0.2,
  maxTokens = 900,
  systemText
}) {
  if (!prompt) throw new Error('Missing prompt.');
  const json = await geminiGenerateContent({
    model: model || process.env.GEMINI_TEXT_MODEL,
    systemInstruction: systemText,
    temperature,
    maxTokens,
    contents: [
      {
        role: 'user',
        parts: [{ text: asString(prompt) }]
      }
    ]
  });
  return extractGeminiText(json);
}

function toGeminiRole(role) {
  const r = String(role || '').toLowerCase();
  if (r === 'assistant' || r === 'ai' || r === 'model') return 'model';
  return 'user';
}

/**
 * 多轮对话：messages（兼容旧的 message 结构）+ systemText -> 返回纯文本
 * messages: [{ role: 'user'|'assistant', content: [{ text: '...' }, ...] }, ...]
 */
async function geminiChat(
  messages,
  systemText,
  model = process.env.GEMINI_TEXT_MODEL,
  temperature = 0.5,
  maxTokens = 4000
) {
  const contents = (messages || []).map((m) => ({
    role: toGeminiRole(m?.role),
    parts: (m?.content || []).map((c) => ({ text: asString(c?.text) }))
  }));

  const json = await geminiGenerateContent({
    model: model || process.env.GEMINI_TEXT_MODEL || 'gemini-1.5-flash',
    systemInstruction: systemText,
    temperature,
    maxTokens,
    contents
  });
  return extractGeminiText(json);
}

module.exports = {
  geminiGenerateContent,
  geminiConverseText,
  geminiChat,
  normalizeGeminiError
};

