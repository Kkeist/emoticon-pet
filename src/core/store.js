const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DEFAULT_SETTINGS } = require('./constants');

const PRESETS_PATH = path.join(__dirname, '..', '..', 'data', 'presets.json');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function atomicWriteJson(filePath, data) {
  ensureDir(path.dirname(filePath));
  const json = JSON.stringify(data, null, 2);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, json, 'utf8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch {
    fs.writeFileSync(filePath, json, 'utf8');
    try { fs.unlinkSync(tmpPath); } catch {}
  }
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function makeId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

function createStore(dataDir) {
  const rootDir = dataDir || path.join(__dirname, '..', '..', 'user-data');
  const settingsPath = path.join(rootDir, 'settings.json');
  const charsPath = path.join(rootDir, 'characters.json');
  const historyDir = path.join(rootDir, 'histories');

  ensureDir(rootDir);
  ensureDir(historyDir);

  function loadSettings() {
    const saved = readJsonSafe(settingsPath, null);
    if (!saved || typeof saved !== 'object') {
      const fresh = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
      atomicWriteJson(settingsPath, fresh);
      return fresh;
    }
    const merged = {
      ...DEFAULT_SETTINGS,
      ...saved,
      profiles: {
        ...DEFAULT_SETTINGS.profiles,
        ...(saved.profiles || {})
      }
    };
    return merged;
  }

  function saveSettings(patch) {
    const current = loadSettings();
    const next = {
      ...current,
      ...patch,
      profiles: patch && patch.profiles
        ? { ...current.profiles, ...patch.profiles }
        : current.profiles
    };
    atomicWriteJson(settingsPath, next);
    return next;
  }

  function loadCharacters() {
    if (!fs.existsSync(charsPath)) {
      const presets = readJsonSafe(PRESETS_PATH, []);
      atomicWriteJson(charsPath, presets);
      return presets;
    }
    const list = readJsonSafe(charsPath, []);
    return Array.isArray(list) ? list : [];
  }

  function saveCharacters(list) {
    atomicWriteJson(charsPath, list);
    return list;
  }

  function getCharacter(charId) {
    return loadCharacters().find((c) => c.id === charId) || null;
  }

  function createCharacter(input = {}) {
    const list = loadCharacters();
    const name = String(input.name || '新角色').trim() || '新角色';
    const char = {
      id: input.id || makeId('char'),
      name,
      iconLabel: String(input.iconLabel || name.slice(0, 1)).trim() || name.slice(0, 1),
      defaultKaomoji: input.defaultKaomoji || '01',
      characterPrompt: String(input.characterPrompt || '').trim(),
      userPrompt: String(input.userPrompt || '').trim(),
      modelOverride: String(input.modelOverride || '').trim(),
      proactiveEnabled: input.proactiveEnabled !== undefined ? Boolean(input.proactiveEnabled) : true,
      proactiveMinutes: Math.max(1, Number(input.proactiveMinutes) || 5),
      windowPos: input.windowPos || null
    };
    list.push(char);
    saveCharacters(list);
    return char;
  }

  function updateCharacter(charId, patch) {
    const list = loadCharacters();
    const idx = list.findIndex((c) => c.id === charId);
    if (idx === -1) return null;
    const prev = list[idx];
    const next = {
      ...prev,
      ...patch,
      id: prev.id
    };
    if (next.name !== undefined) {
      next.name = String(next.name).trim() || prev.name;
    }
    if (next.proactiveMinutes !== undefined) {
      next.proactiveMinutes = Math.max(1, Number(next.proactiveMinutes) || 10);
    }
    list[idx] = next;
    saveCharacters(list);
    return next;
  }

  function deleteCharacter(charId) {
    const list = loadCharacters();
    const next = list.filter((c) => c.id !== charId);
    saveCharacters(next);
    const histFile = path.join(historyDir, `${charId}.json`);
    try {
      if (fs.existsSync(histFile)) fs.unlinkSync(histFile);
    } catch {}
    return next;
  }

  function historyFile(charId) {
    const safeId = String(charId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
    return path.join(historyDir, `${safeId}.json`);
  }

  function loadHistory(charId) {
    const raw = readJsonSafe(historyFile(charId), null);
    if (!raw || typeof raw !== 'object') {
      return { summary: '', messages: [] };
    }
    return {
      summary: String(raw.summary || ''),
      messages: Array.isArray(raw.messages) ? raw.messages : []
    };
  }

  function saveHistory(charId, history) {
    const safe = {
      summary: String(history.summary || ''),
      messages: Array.isArray(history.messages) ? history.messages : []
    };
    atomicWriteJson(historyFile(charId), safe);
    return safe;
  }

  function appendMessage(charId, msg) {
    const hist = loadHistory(charId);
    const entry = {
      id: msg.id || makeId('msg'),
      role: msg.role === 'assistant' ? 'assistant' : 'user',
      content: String(msg.content || ''),
      kaomojiId: msg.kaomojiId || undefined,
      promptLog: msg.promptLog || undefined,
      timestamp: msg.timestamp || Date.now()
    };
    hist.messages.push(entry);
    saveHistory(charId, hist);
    return { history: hist, message: entry };
  }

  function updateMessage(charId, msgId, patch) {
    const hist = loadHistory(charId);
    const idx = hist.messages.findIndex((m) => m.id === msgId);
    if (idx === -1) return null;
    hist.messages[idx] = {
      ...hist.messages[idx],
      ...patch,
      id: hist.messages[idx].id
    };
    saveHistory(charId, hist);
    return hist;
  }

  function deleteMessage(charId, msgId, fallbackIndex) {
    const hist = loadHistory(charId);
    const beforeLen = hist.messages.length;
    if (msgId) {
      hist.messages = hist.messages.filter((m) => m.id !== msgId);
    }
    if (hist.messages.length === beforeLen && Number.isInteger(fallbackIndex) && fallbackIndex >= 0 && fallbackIndex < hist.messages.length) {
      hist.messages.splice(fallbackIndex, 1);
    }
    saveHistory(charId, hist);
    return hist;
  }

  function restoreMessage(charId, msg, index) {
    const hist = loadHistory(charId);
    const pos = Math.max(0, Math.min(hist.messages.length, Number.isInteger(index) ? index : hist.messages.length));
    hist.messages.splice(pos, 0, msg);
    saveHistory(charId, hist);
    return hist;
  }

  function clearHistory(charId) {
    return saveHistory(charId, { summary: '', messages: [] });
  }

  function updateSummary(charId, summary) {
    const hist = loadHistory(charId);
    hist.summary = String(summary || '');
    return saveHistory(charId, hist);
  }

  return {
    rootDir,
    loadSettings,
    saveSettings,
    loadCharacters,
    saveCharacters,
    getCharacter,
    createCharacter,
    updateCharacter,
    deleteCharacter,
    loadHistory,
    saveHistory,
    appendMessage,
    updateMessage,
    deleteMessage,
    restoreMessage,
    clearHistory,
    updateSummary
  };
}

module.exports = { createStore, makeId };
