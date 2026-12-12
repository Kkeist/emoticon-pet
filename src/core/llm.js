const fs = require('fs');
const path = require('path');

const PROVIDERS_PATH = path.join(__dirname, '..', '..', 'data', 'providers.json');

let cachedProviders = null;

function loadProviders() {
  if (cachedProviders) return cachedProviders;
  cachedProviders = JSON.parse(fs.readFileSync(PROVIDERS_PATH, 'utf8'));
  return cachedProviders;
}

function findProvider(providerId) {
  const list = loadProviders();
  return list.find((p) => p.id === providerId) || list[0];
}

function maskSecret(text, apiKey) {
  if (!text) return '';
  let out = String(text);
  if (apiKey && apiKey.length >= 6) {
    out = out.split(apiKey).join('***');
  }
  return out;
}

const OPEN_THINK_RE = /<think(?:ing)?>/i;
const CLOSE_THINK_RE = /<\/think(?:ing)?>/i;

function partialTagKeep(str, tags) {
  let keep = 0;
  const lower = str.toLowerCase();
  for (const tag of tags) {
    const max = Math.min(str.length, tag.length - 1);
    for (let n = max; n >= 1; n--) {
      if (tag.startsWith(lower.slice(-n))) {
        keep = Math.max(keep, n);
        break;
      }
    }
  }
  return keep;
}

function createThinkStreamFilter() {
  let pending = '';
  let inThink = false;
  return {
    push(chunk) {
      if (!chunk) return '';
      pending += chunk;
      let out = '';
      while (true) {
        if (inThink) {
          const m = pending.match(CLOSE_THINK_RE);
          if (!m) {
            const keep = Math.max(16, partialTagKeep(pending, ['</think>', '</thinking>']));
            if (pending.length > keep) pending = pending.slice(-keep);
            return out;
          }
          pending = pending.slice(m.index + m[0].length);
          inThink = false;
          continue;
        }
        const m = pending.match(OPEN_THINK_RE);
        if (!m) {
          const keep = partialTagKeep(pending, ['<think>', '<thinking>']);
          out += pending.slice(0, pending.length - keep);
          pending = pending.slice(pending.length - keep);
          return out;
        }
        out += pending.slice(0, m.index);
        pending = pending.slice(m.index + m[0].length);
        inThink = true;
      }
    },
    flush() {
      if (inThink) {
        pending = '';
        return '';
      }
      const rest = pending;
      pending = '';
      return rest;
    }
  };
}

function resolveProviderConfig(settings, modelOverride) {
  const provider = findProvider(settings.providerId);
  const saved = (settings.profiles && settings.profiles[provider.id]) || {};
  const url = saved.url !== undefined ? saved.url : (provider.defaultUrl || '');
  const apiKey = saved.apiKey || '';
  const model = (modelOverride && modelOverride.trim()) || saved.model || '';
  return {
    providerId: provider.id,
    providerName: provider.name,
    adapter: provider.adapter || 'openai',
    url: String(url || '').trim(),
    apiKey: String(apiKey || '').trim(),
    model: String(model || '').trim(),
    keyOptional: Boolean(provider.keyOptional),
    canListModels: Boolean(provider.canListModels),
    staticModels: provider.staticModels || []
  };
}

function buildOpenAiChatUrl(baseUrl) {
  let clean = String(baseUrl || '').replace(/\/+$/, '');
  if (!clean) return '';
  if (clean.endsWith('/chat/completions')) return clean;
  if (!clean.endsWith('/v1')) clean += '/v1';
  return `${clean}/chat/completions`;
}

function buildOpenAiModelsUrl(baseUrl) {
  let clean = String(baseUrl || '').replace(/\/+$/, '');
  if (!clean) return '';
  if (clean.endsWith('/models')) return clean;
  if (clean.endsWith('/chat/completions')) {
    return clean.replace(/\/chat\/completions$/, '/models');
  }
  if (!clean.endsWith('/v1')) clean += '/v1';
  return `${clean}/models`;
}

function formatHttpError(status, detail, apiKey) {
  const safeDetail = maskSecret(detail || '', apiKey);
  if (status === 401 || status === 403) return `密钥无效或无权限 (${status})${safeDetail ? `：${safeDetail}` : ''}`;
  if (status === 429) return `请求过于频繁或额度受限 (429)${safeDetail ? `：${safeDetail}` : ''}`;
  if (status === 404) return `接口地址或模型名不存在 (404)${safeDetail ? `：${safeDetail}` : ''}`;
  return `模型服务返回错误 (${status})${safeDetail ? `：${safeDetail}` : ''}`;
}

async function listModels(config) {
  if (!config.canListModels) {
    return config.staticModels || [];
  }
  if (!config.url) {
    throw new Error('请先填写接口地址');
  }

  if (config.adapter === 'google') {
    const base = config.url.replace(/\/+$/, '');
    const res = await fetch(`${base}/models`, {
      headers: config.apiKey ? { 'x-goog-api-key': config.apiKey } : {}
    });
    if (!res.ok) throw new Error(formatHttpError(res.status, '', config.apiKey));
    const json = await res.json();
    return (json.models || [])
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter(Boolean)
      .sort();
  }

  const modelsUrl = buildOpenAiModelsUrl(config.url);
  const headers = {};
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
  const res = await fetch(modelsUrl, { headers });
  if (!res.ok) {
    let detail = '';
    try {
      const errJson = await res.json();
      detail = errJson.error?.message || errJson.message || '';
    } catch {}
    throw new Error(formatHttpError(res.status, detail, config.apiKey));
  }
  const json = await res.json();
  const rawList = Array.isArray(json.data) ? json.data : Array.isArray(json.models) ? json.models : [];
  return rawList
    .map((m) => (typeof m === 'string' ? m : m.id || m.name || ''))
    .filter((id) => id && !/embedding/i.test(id))
    .sort();
}

async function resolveDefaultModelIfEmpty(config) {
  if (config.model) return config.model;
  if (config.canListModels && config.url) {
    try {
      const models = await listModels(config);
      if (models.length > 0) return models[0];
    } catch {}
  }
  return '';
}

async function streamOpenAi(config, opts, callbacks) {
  const chatUrl = buildOpenAiChatUrl(config.url);
  if (!chatUrl) throw new Error('请先填写接口地址');
  const model = await resolveDefaultModelIfEmpty(config);
  if (!model) throw new Error('未选择模型，请先在设置中拉取并选择模型');

  const apiMessages = [];
  if (opts.systemPrompt) {
    apiMessages.push({ role: 'system', content: opts.systemPrompt });
  }
  for (const m of opts.messages || []) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
    apiMessages.push({ role: m.role, content: String(m.content || '') });
  }

  const body = {
    model,
    messages: apiMessages,
    stream: true,
    temperature: opts.temperature ?? 0.82,
    max_tokens: opts.maxTokens || 220
  };

  if (opts.disableThinking) {
    body.chat_template_kwargs = { enable_thinking: false, clear_thinking: true };
    body.enable_thinking = false;
    body.reasoning_effort = 'none';
  }

  const headers = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;

  const res = await fetch(chatUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: opts.signal
  });

  if (!res.ok) {
    let detail = '';
    try {
      const errJson = await res.json();
      detail = errJson.error?.message || errJson.message || '';
    } catch {}
    throw new Error(formatHttpError(res.status, detail, config.apiKey));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  const thinkFilter = createThinkStreamFilter();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const dataStr = trimmed.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(dataStr);
        const choice = parsed.choices && parsed.choices[0];
        const delta = choice && (choice.delta?.content ?? choice.message?.content);
        if (typeof delta === 'string' && delta) {
          const clean = thinkFilter.push(delta);
          if (clean && callbacks.onDelta) callbacks.onDelta(clean);
        }
      } catch {}
    }
  }

  const tail = thinkFilter.flush();
  if (tail && callbacks.onDelta) callbacks.onDelta(tail);
}

async function streamClaude(config, opts, callbacks) {
  if (!config.url) throw new Error('请先填写接口地址');
  if (!config.apiKey) throw new Error('请先填写 Claude API 密钥');
  const model = config.model || (config.staticModels && config.staticModels[0]) || 'claude-3-5-haiku-20241022';

  const base = config.url.replace(/\/+$/, '');
  const endpoint = base.endsWith('/v1/messages') ? base : `${base}/v1/messages`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model,
      max_tokens: opts.maxTokens || 220,
      temperature: opts.temperature ?? 0.82,
      system: opts.systemPrompt || undefined,
      stream: true,
      messages: (opts.messages || [])
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
        .map((m) => ({ role: m.role, content: String(m.content || '') }))
    }),
    signal: opts.signal
  });

  if (!res.ok) {
    let detail = '';
    try {
      const errJson = await res.json();
      detail = errJson.error?.message || '';
    } catch {}
    throw new Error(formatHttpError(res.status, detail, config.apiKey));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const dataStr = trimmed.slice(5).trim();
      if (!dataStr) continue;
      try {
        const parsed = JSON.parse(dataStr);
        if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
          if (callbacks.onDelta) callbacks.onDelta(parsed.delta.text);
        }
      } catch {}
    }
  }
}

async function streamGoogle(config, opts, callbacks) {
  if (!config.url) throw new Error('请先填写接口地址');
  if (!config.apiKey) throw new Error('请先填写 Gemini API 密钥');
  if (!config.model) throw new Error('请先选择 Gemini 模型');

  const base = config.url.replace(/\/+$/, '');
  const endpoint = `${base}/models/${encodeURIComponent(config.model)}:streamGenerateContent?alt=sse`;

  const contents = (opts.messages || [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }]
    }));

  const body = {
    contents,
    generationConfig: {
      temperature: opts.temperature ?? 0.82,
      maxOutputTokens: opts.maxTokens || 220
    }
  };
  if (opts.systemPrompt) {
    body.systemInstruction = { parts: [{ text: opts.systemPrompt }] };
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': config.apiKey
    },
    body: JSON.stringify(body),
    signal: opts.signal
  });

  if (!res.ok) {
    let detail = '';
    try {
      const errJson = await res.json();
      detail = errJson.error?.message || '';
    } catch {}
    throw new Error(formatHttpError(res.status, detail, config.apiKey));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const dataStr = trimmed.slice(5).trim();
      if (!dataStr) continue;
      try {
        const parsed = JSON.parse(dataStr);
        const text = parsed.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        if (text && callbacks.onDelta) callbacks.onDelta(text);
      } catch {}
    }
  }
}

async function streamChat(config, opts, callbacks = {}) {
  try {
    if (config.adapter === 'claude') {
      await streamClaude(config, opts, callbacks);
    } else if (config.adapter === 'google') {
      await streamGoogle(config, opts, callbacks);
    } else {
      await streamOpenAi(config, opts, callbacks);
    }
    if (callbacks.onDone) callbacks.onDone();
  } catch (err) {
    if (err && err.name === 'AbortError') {
      if (callbacks.onError) callbacks.onError('请求已取消或超时');
      return;
    }
    const rawMsg = err && err.message ? err.message : String(err);
    const friendly = /fetch failed|ECONNREFUSED/i.test(rawMsg)
      ? '连不上模型服务，请确认 LM Studio 本地服务器已启动（端口 1234）或检查接口地址。'
      : maskSecret(rawMsg, config.apiKey);
    if (callbacks.onError) callbacks.onError(friendly);
    else throw new Error(friendly);
  }
}

async function completeText(config, opts) {
  let out = '';
  let errMsg = null;
  await streamChat(config, opts, {
    onDelta: (t) => { out += t; },
    onError: (e) => { errMsg = e; }
  });
  if (errMsg) throw new Error(errMsg);
  return out.trim();
}

module.exports = {
  loadProviders,
  findProvider,
  resolveProviderConfig,
  createThinkStreamFilter,
  listModels,
  streamChat,
  completeText
};
