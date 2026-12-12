const fs = require('fs');
const path = require('path');

const KAOMOJI_PATH = path.join(__dirname, '..', '..', 'data', 'kaomoji.json');

let cachedList = null;

function loadKaomojiList(customPath) {
  if (!customPath && cachedList) return cachedList;
  const target = customPath || KAOMOJI_PATH;
  const raw = fs.readFileSync(target, 'utf8');
  const list = JSON.parse(raw);
  if (!customPath) cachedList = list;
  return list;
}

function normalizeId(rawId) {
  if (rawId == null) return '';
  const digits = String(rawId).replace(/\D/g, '');
  if (!digits) return '';
  const n = parseInt(digits, 10);
  if (!Number.isFinite(n) || n <= 0) return '';
  return n < 10 ? `0${n}` : String(n);
}

function getKaomojiById(id, list) {
  const items = list || loadKaomojiList();
  const norm = normalizeId(id);
  const found = items.find((item) => item.id === norm);
  return found || items[0] || { id: '01', kaomoji: '(・ω・)', label: '平静' };
}

function buildKaomojiPromptBlock(list) {
  const items = list || loadKaomojiList();
  const lines = items.map((item) => `${item.id}:${item.label}`).join(' | ');
  return [
    '【表情编号】',
    '回复开头必须带 [e:编号]（如 [e:01]），紧跟 1 句简短对话（25字以内）。不要输出颜文字本体、旁白或动作。',
    `编号：${lines}`
  ].join('\n');
}

const TAG_RE = /\[(?:(?:e|emo|emoji|face)\s*[:：=]?\s*)?(\d{1,2})\s*\]/i;
const GLOBAL_TAG_RE = /\[(?:(?:e|emo|emoji|face)\s*[:：=]?\s*)?(\d{1,2})\s*\]/gi;

function parseKaomojiOnce(text, defaultId = '01', list) {
  const raw = String(text || '');
  let chosenId = normalizeId(defaultId) || '01';
  const match = raw.match(TAG_RE);
  if (match) {
    const candidate = normalizeId(match[1]);
    const items = list || loadKaomojiList();
    if (items.some((x) => x.id === candidate)) {
      chosenId = candidate;
    }
  }
  const cleanText = raw.replace(GLOBAL_TAG_RE, '').trim();
  const entry = getKaomojiById(chosenId, list);
  return {
    kaomojiId: entry.id,
    kaomoji: entry.kaomoji,
    cleanText
  };
}

function createKaomojiStreamParser(defaultId = '01', list) {
  const items = list || loadKaomojiList();
  let headPending = '';
  let headResolved = false;
  let seenText = false;
  let midPending = '';
  let chosenId = normalizeId(defaultId) || '01';

  function applyTag(rawId) {
    const candidate = normalizeId(rawId);
    if (items.some((x) => x.id === candidate)) {
      chosenId = candidate;
      return getKaomojiById(chosenId, items);
    }
    return null;
  }

  function stripMidTags(chunk) {
    midPending += chunk;
    let out = '';
    let changed = null;

    while (midPending.length > 0) {
      const idx = midPending.indexOf('[');
      if (idx === -1) {
        out += midPending;
        midPending = '';
        break;
      }
      if (idx > 0) {
        out += midPending.slice(0, idx);
        midPending = midPending.slice(idx);
      }
      const closeIdx = midPending.indexOf(']');
      if (closeIdx === -1) {
        if (midPending.length > 14) {
          out += midPending[0];
          midPending = midPending.slice(1);
          continue;
        }
        break;
      }
      const seg = midPending.slice(0, closeIdx + 1);
      const m = seg.match(TAG_RE);
      if (m) {
        const entry = applyTag(m[1]);
        if (entry) changed = entry;
      } else {
        out += seg;
      }
      midPending = midPending.slice(closeIdx + 1);
    }

    if (!seenText && out) {
      out = out.replace(/^\s+/, '');
      if (out) seenText = true;
    }
    return { text: out, kaomojiChanged: changed };
  }

  return {
    push(delta) {
      if (!delta) return { text: '', kaomojiChanged: null };
      if (!headResolved) {
        headPending += delta;
        const trimmedStart = headPending.replace(/^[\s\uFEFF]+/, '');
        if (!trimmedStart) return { text: '', kaomojiChanged: null };

        if (trimmedStart[0] === '[') {
          const closeIdx = trimmedStart.indexOf(']');
          if (closeIdx === -1 && trimmedStart.length < 14) {
            return { text: '', kaomojiChanged: null };
          }
          if (closeIdx !== -1) {
            const tagSeg = trimmedStart.slice(0, closeIdx + 1);
            const m = tagSeg.match(TAG_RE);
            if (m) {
              const entry = applyTag(m[1]);
              const rest = trimmedStart.slice(closeIdx + 1).replace(/^\s+/, '');
              headPending = '';
              headResolved = true;
              const mid = stripMidTags(rest);
              return { text: mid.text, kaomojiChanged: mid.kaomojiChanged || entry };
            }
          }
        }
        headResolved = true;
        const rest = trimmedStart;
        headPending = '';
        return stripMidTags(rest);
      }
      return stripMidTags(delta);
    },

    flush() {
      let out = '';
      let changed = null;
      if (!headResolved && headPending) {
        const res = parseKaomojiOnce(headPending, chosenId, items);
        if (res.kaomojiId !== chosenId) {
          chosenId = res.kaomojiId;
          changed = getKaomojiById(chosenId, items);
        }
        out += res.cleanText;
        headPending = '';
        headResolved = true;
      }
      if (midPending) {
        out += midPending.replace(GLOBAL_TAG_RE, '');
        midPending = '';
      }
      return { text: out, kaomojiChanged: changed };
    },

    getCurrent() {
      return getKaomojiById(chosenId, items);
    }
  };
}

module.exports = {
  loadKaomojiList,
  normalizeId,
  getKaomojiById,
  buildKaomojiPromptBlock,
  parseKaomojiOnce,
  createKaomojiStreamParser
};
