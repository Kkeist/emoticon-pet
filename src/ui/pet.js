const params = new URLSearchParams(window.location.search);
const charId = params.get('charId') || '';

const petRoot = document.getElementById('petRoot');
const faceBox = document.getElementById('faceBox');
const charNameTag = document.getElementById('charNameTag');
const kaomojiText = document.getElementById('kaomojiText');
const bubbleWrap = document.getElementById('bubbleWrap');
const bubbleText = document.getElementById('bubbleText');
const inputPanel = document.getElementById('inputPanel');
const chatInput = document.getElementById('chatInput');
const btnDismissBubble = document.getElementById('btnDismissBubble');
const btnSend = document.getElementById('btnSend');
const btnStop = document.getElementById('btnStop');
const petMenu = document.getElementById('petMenu');
const menuLook = document.getElementById('menuLook');
const menuDelLast = document.getElementById('menuDelLast');
const menuManager = document.getElementById('menuManager');
const menuPin = document.getElementById('menuPin');
const menuClose = document.getElementById('menuClose');

let character = null;
let kaomojiMap = new Map();
let isStreaming = false;
let isPinned = true;
let hadBubbleBeforeInput = false;

function setMenuOpen(open) {
  petMenu.classList.toggle('hidden', !open);
  syncWindowSize();
}

function findKaomoji(id) {
  return kaomojiMap.get(id) || ':3';
}

function setKaomojiDisplay(text, animate = false) {
  if (!text) return;
  const changed = kaomojiText.textContent !== text;
  kaomojiText.textContent = text;
  if (animate && changed) {
    kaomojiText.classList.remove('pop');
    void kaomojiText.offsetWidth;
    kaomojiText.classList.add('pop');
  }
}

function showBubble(text, { streaming = false, error = false } = {}) {
  inputPanel.classList.add('hidden');
  faceBox.classList.remove('is-open');

  bubbleWrap.classList.remove('hidden');
  bubbleText.textContent = text || '';
  bubbleText.classList.toggle('streaming', streaming);
  bubbleText.classList.toggle('error', error);
  bubbleText.scrollTop = bubbleText.scrollHeight;
  syncWindowSize();
}

function hideBubble() {
  bubbleWrap.classList.add('hidden');
  syncWindowSize();
}

function setInputOpen(open) {
  if (open) {
    hadBubbleBeforeInput = !bubbleWrap.classList.contains('hidden');
    bubbleWrap.classList.add('hidden');
    inputPanel.classList.remove('hidden');
    faceBox.classList.add('is-open');
    chatInput.focus();
  } else {
    inputPanel.classList.add('hidden');
    faceBox.classList.remove('is-open');
    if (hadBubbleBeforeInput && bubbleText.textContent) {
      bubbleWrap.classList.remove('hidden');
    }
  }
  syncWindowSize();
}

function setStreamingUi(streaming) {
  isStreaming = streaming;
  btnSend.classList.toggle('hidden', streaming);
  btnStop.classList.toggle('hidden', !streaming);
}

function autoGrowTextarea() {
  chatInput.style.height = 'auto';
  chatInput.style.height = `${Math.min(88, Math.max(23, chatInput.scrollHeight))}px`;
  syncWindowSize();
}

let resizeTimer = null;
function syncWindowSize() {
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const rect = petRoot.getBoundingClientRect();
    const w = Math.ceil(rect.width) + 4;
    const h = Math.ceil(rect.height) + 8;
    window.rpApi.resizePet(w, h);
  }, 16);
}

function applyLatestFromHistory(history) {
  const msgs = (history && history.messages) || [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role === 'assistant') {
      if (msgs[i].kaomojiId) {
        setKaomojiDisplay(findKaomoji(msgs[i].kaomojiId), false);
      }
      showBubble(msgs[i].content);
      return;
    }
  }
  if (character) {
    setKaomojiDisplay(findKaomoji(character.defaultKaomoji || '01'), false);
  }
  hideBubble();
}

async function handleSend() {
  const text = chatInput.value.trim();
  if (!text || isStreaming) return;
  chatInput.value = '';
  autoGrowTextarea();
  showBubble('…', { streaming: true });
  await window.rpApi.sendMessage(charId, text);
}

function syncPetLang(lang) {
  window.rpI18n.setLang(lang || 'zh');
  window.rpI18n.applyDom();
  menuPin.textContent = window.rpI18n.t(isPinned ? '置顶 ✓' : '置顶');
}

async function init() {
  const data = await window.rpApi.bootstrap(charId);
  if (!data || !data.character) return;
  character = data.character;
  for (const item of data.kaomojiList || []) {
    kaomojiMap.set(item.id, item.kaomoji);
  }
  if (data.settings && data.settings.theme) {
    document.documentElement.setAttribute('data-theme', data.settings.theme);
  }
  syncPetLang(data.settings && data.settings.lang);

  document.title = character.name;
  charNameTag.textContent = character.name;
  setKaomojiDisplay(findKaomoji(character.defaultKaomoji || '01'), false);
  applyLatestFromHistory(data.history);

  const ro = new ResizeObserver(() => syncWindowSize());
  ro.observe(petRoot);
  syncWindowSize();
}

// Left-click: drag to move; click Name -> poke to talk; click Kaomoji -> toggle input box
let dragState = null;
faceBox.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  const hitPart = e.target === charNameTag ? 'name' : 'kaomoji';
  const current = {
    startScreenX: e.screenX,
    startScreenY: e.screenY,
    winX: null,
    winY: null,
    moved: false,
    hitPart
  };
  dragState = current;
  window.rpApi.getPetPos().then((pos) => {
    if (dragState === current && Array.isArray(pos)) {
      current.winX = pos[0];
      current.winY = pos[1];
    }
  });
});

window.addEventListener('mousemove', (e) => {
  if (!dragState) return;
  const dx = e.screenX - dragState.startScreenX;
  const dy = e.screenY - dragState.startScreenY;
  if (!dragState.moved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
    dragState.moved = true;
  }
  if (dragState.moved && dragState.winX !== null) {
    window.rpApi.movePetTo(dragState.winX + dx, dragState.winY + dy);
  }
});

window.addEventListener('mouseup', () => {
  if (!dragState) return;
  const { moved, hitPart } = dragState;
  dragState = null;
  if (moved) return;

  if (hitPart === 'name') {
    setMenuOpen(false);
    if (!isStreaming) {
      showBubble('…', { streaming: true });
      window.rpApi.pokePet(charId);
    }
  } else {
    setMenuOpen(false);
    setInputOpen(inputPanel.classList.contains('hidden'));
  }
});

// Right-click: toggle crisp B&W context menu
window.addEventListener('contextmenu', (e) => {
  if (e.target === chatInput) return;
  e.preventDefault();
  setMenuOpen(petMenu.classList.contains('hidden'));
});

window.addEventListener('mousedown', (e) => {
  if (!petMenu.classList.contains('hidden') && !petMenu.contains(e.target)) {
    setMenuOpen(false);
  }
});

window.addEventListener('blur', () => {
  if (!petMenu.classList.contains('hidden')) setMenuOpen(false);
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !petMenu.classList.contains('hidden')) {
    setMenuOpen(false);
  }
});

menuLook.addEventListener('click', () => {
  setMenuOpen(false);
  if (!isStreaming) {
    showBubble(window.rpI18n.t('看屏幕中…'), { streaming: true });
    window.rpApi.lookScreen(charId);
  }
});

menuDelLast.addEventListener('click', () => {
  setMenuOpen(false);
  window.rpApi.deleteLastMessage(charId);
});

menuManager.addEventListener('click', () => {
  setMenuOpen(false);
  window.rpApi.openManager();
});

menuPin.addEventListener('click', async () => {
  isPinned = !isPinned;
  const actual = await window.rpApi.setAlwaysOnTop(isPinned);
  isPinned = actual;
  menuPin.textContent = window.rpI18n.t(actual ? '置顶 ✓' : '置顶');
  setMenuOpen(false);
});

menuClose.addEventListener('click', () => {
  setMenuOpen(false);
  window.rpApi.closePet(charId);
});

btnDismissBubble.addEventListener('click', () => {
  hideBubble();
});

btnSend.addEventListener('click', handleSend);

btnStop.addEventListener('click', () => {
  window.rpApi.stopStream(charId);
});

chatInput.addEventListener('input', autoGrowTextarea);

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    handleSend();
  } else if (e.key === 'Escape') {
    setInputOpen(false);
  }
});

window.rpApi.onStreamStart((payload) => {
  if (payload.charId !== charId) return;
  setStreamingUi(true);
  if (payload.kaomoji && payload.kaomoji.kaomoji) {
    setKaomojiDisplay(payload.kaomoji.kaomoji, true);
  }
  showBubble(payload.statusText || '…', { streaming: true });
});

window.rpApi.onStreamKaomoji((payload) => {
  if (payload.charId !== charId) return;
  if (payload.kaomoji && payload.kaomoji.kaomoji) {
    setKaomojiDisplay(payload.kaomoji.kaomoji, true);
  }
});

window.rpApi.onStreamDelta((payload) => {
  if (payload.charId !== charId) return;
  showBubble(payload.fullText, { streaming: true });
});

window.rpApi.onStreamEnd((payload) => {
  if (payload.charId !== charId) return;
  setStreamingUi(false);
  if (payload.kaomoji && payload.kaomoji.kaomoji) {
    setKaomojiDisplay(payload.kaomoji.kaomoji, true);
  }
  if (payload.text) {
    showBubble(payload.text, { streaming: false });
  } else {
    applyLatestFromHistory(payload.history);
  }
});

window.rpApi.onStreamError((payload) => {
  if (payload.charId !== charId) return;
  setStreamingUi(false);
  showBubble(payload.error || '生成失败', { streaming: false, error: true });
});

window.rpApi.onChatUpdated((payload) => {
  if (payload.charId !== charId || isStreaming) return;
  applyLatestFromHistory(payload.history);
});

window.rpApi.onCharUpdated((updated) => {
  if (!updated || updated.id !== charId) return;
  character = updated;
  document.title = character.name;
  charNameTag.textContent = character.name;
});

window.rpApi.onSettings((settings) => {
  if (settings && settings.theme) {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }
  if (settings && settings.lang) {
    syncPetLang(settings.lang);
  }
});

init();
