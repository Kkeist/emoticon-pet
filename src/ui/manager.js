const t = (k) => window.rpI18n.t(k);

const state = {
  settings: null,
  characters: [],
  providers: [],
  kaomojiList: [],
  openCharIds: new Set(),
  selectedCharId: null,
  activeView: 'char',
  activeSubTab: 'messages',
  history: { summary: '', messages: [] },
  editingMsgId: null,
  expandedPromptIds: new Set(),
  streamingCharId: null,
  streamingText: '',
  streamingKaomoji: null,
  confirmState: null,
  defaultShortcutDir: ''
};

const el = {
  charList: document.getElementById('charList'),
  btnLangToggle: document.getElementById('btnLangToggle'),
  btnNewChar: document.getElementById('btnNewChar'),
  btnOpenSettings: document.getElementById('btnOpenSettings'),
  btnCreateMgrShortcut: document.getElementById('btnCreateMgrShortcut'),

  viewChar: document.getElementById('viewChar'),
  viewSettings: document.getElementById('viewSettings'),
  activeCharTitle: document.getElementById('activeCharTitle'),
  tabMessages: document.getElementById('tabMessages'),
  tabProfile: document.getElementById('tabProfile'),
  btnTogglePet: document.getElementById('btnTogglePet'),
  btnLookScreenMgr: document.getElementById('btnLookScreenMgr'),

  subMessages: document.getElementById('subMessages'),
  subProfile: document.getElementById('subProfile'),
  msgCountText: document.getElementById('msgCountText'),
  btnToggleSummary: document.getElementById('btnToggleSummary'),
  btnTogglePrompt: document.getElementById('btnTogglePrompt'),
  btnCompressNow: document.getElementById('btnCompressNow'),
  btnClearMsgs: document.getElementById('btnClearMsgs'),
  summaryBox: document.getElementById('summaryBox'),
  summaryInput: document.getElementById('summaryInput'),
  btnSaveSummary: document.getElementById('btnSaveSummary'),
  promptBox: document.getElementById('promptBox'),
  promptMeta: document.getElementById('promptMeta'),
  promptPreview: document.getElementById('promptPreview'),
  btnRefreshPrompt: document.getElementById('btnRefreshPrompt'),
  btnCopyPrompt: document.getElementById('btnCopyPrompt'),
  msgList: document.getElementById('msgList'),
  mgrChatInput: document.getElementById('mgrChatInput'),
  btnMgrSend: document.getElementById('btnMgrSend'),
  btnMgrStop: document.getElementById('btnMgrStop'),

  editName: document.getElementById('editName'),
  editDefaultKaomoji: document.getElementById('editDefaultKaomoji'),
  editCharPrompt: document.getElementById('editCharPrompt'),
  editUserPrompt: document.getElementById('editUserPrompt'),
  editModelOverride: document.getElementById('editModelOverride'),
  editProactive: document.getElementById('editProactive'),
  editProactiveMin: document.getElementById('editProactiveMin'),
  btnSaveChar: document.getElementById('btnSaveChar'),
  btnCreateCharShortcut: document.getElementById('btnCreateCharShortcut'),
  btnDeleteChar: document.getElementById('btnDeleteChar'),

  setProvider: document.getElementById('setProvider'),
  setUrl: document.getElementById('setUrl'),
  setApiKey: document.getElementById('setApiKey'),
  btnToggleKey: document.getElementById('btnToggleKey'),
  setModel: document.getElementById('setModel'),
  modelSuggestions: document.getElementById('modelSuggestions'),
  btnFetchModels: document.getElementById('btnFetchModels'),
  setTemp: document.getElementById('setTemp'),
  setMaxTokens: document.getElementById('setMaxTokens'),
  setDisableThinking: document.getElementById('setDisableThinking'),
  btnTestLlm: document.getElementById('btnTestLlm'),
  llmTestStatus: document.getElementById('llmTestStatus'),
  setCompressEnabled: document.getElementById('setCompressEnabled'),
  setCompressThreshold: document.getElementById('setCompressThreshold'),
  setCompressKeep: document.getElementById('setCompressKeep'),
  setSenseWindow: document.getElementById('setSenseWindow'),
  setSenseOcr: document.getElementById('setSenseOcr'),
  setAutoOcr: document.getElementById('setAutoOcr'),
  btnTestContext: document.getElementById('btnTestContext'),
  contextPreview: document.getElementById('contextPreview'),
  setShortcutDir: document.getElementById('setShortcutDir'),
  btnPickShortcutDir: document.getElementById('btnPickShortcutDir'),
  btnOpenShortcutDir: document.getElementById('btnOpenShortcutDir'),
  shortcutStatus: document.getElementById('shortcutStatus'),
  setTheme: document.getElementById('setTheme'),
  setLang: document.getElementById('setLang'),
  btnSaveSettings: document.getElementById('btnSaveSettings'),

  creditAvatar: document.getElementById('creditAvatar'),
  creditLine1: document.getElementById('creditLine1'),
  creditLine2: document.getElementById('creditLine2'),
  creditLink: document.getElementById('creditLink'),

  toast: document.getElementById('toast'),
  toastText: document.getElementById('toastText'),
  toastAction: document.getElementById('toastAction'),
  toastClose: document.getElementById('toastClose')
};

let toastTimer = null;
function showToast(text, { actionLabel = null, onAction = null, duration = 3200 } = {}) {
  if (toastTimer) clearTimeout(toastTimer);
  el.toastText.textContent = text;
  if (actionLabel && onAction) {
    el.toastAction.textContent = actionLabel;
    el.toastAction.classList.remove('hidden');
    el.toastAction.onclick = () => {
      hideToast();
      onAction();
    };
  } else {
    el.toastAction.classList.add('hidden');
    el.toastAction.onclick = null;
  }
  el.toast.classList.remove('hidden');
  toastTimer = setTimeout(hideToast, duration);
}

function hideToast() {
  el.toast.classList.add('hidden');
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
}

function getSelectedChar() {
  return state.characters.find((c) => c.id === state.selectedCharId) || null;
}

function kaomojiTextById(id) {
  const found = state.kaomojiList.find((k) => k.id === id);
  return found ? found.kaomoji : ':3';
}

function fillKaomojiSelect(selectEl, selectedId) {
  selectEl.innerHTML = '';
  const isEn = window.rpI18n.getLang() === 'en';
  for (const k of state.kaomojiList) {
    const opt = document.createElement('option');
    opt.value = k.id;
    opt.textContent = isEn ? `${k.id}  ${k.kaomoji}` : `${k.id}  ${k.kaomoji}  ${k.label}`;
    if (k.id === selectedId) opt.selected = true;
    selectEl.appendChild(opt);
  }
}

function renderCredit() {
  el.creditAvatar.src = t('credit.avatar');
  el.creditLine1.textContent = t('credit.line1');
  const line2 = t('credit.line2');
  el.creditLine2.textContent = line2;
  el.creditLine2.classList.toggle('hidden', !line2);
  el.creditLink.textContent = t('credit.linkText');
  el.creditLink.dataset.url = t('credit.url');
}

function applyLanguage(lang) {
  window.rpI18n.setLang(lang || 'zh');
  window.rpI18n.applyDom();
  el.btnLangToggle.textContent = window.rpI18n.getLang() === 'en' ? '中' : 'EN';
  el.setLang.value = window.rpI18n.getLang();
  renderCredit();
  renderSidebar();
  renderCharHeaderAndProfile();
  renderMessages();
}

function renderSidebar() {
  el.charList.innerHTML = '';
  for (const char of state.characters) {
    const isOpen = state.openCharIds.has(char.id);
    const isSelected = state.activeView === 'char' && state.selectedCharId === char.id;

    const item = document.createElement('div');
    item.className = `char-item${isSelected ? ' selected' : ''}`;

    const left = document.createElement('div');
    left.className = 'char-item-left';

    const badge = document.createElement('div');
    badge.className = 'char-badge';
    badge.textContent = kaomojiTextById(char.defaultKaomoji || '01');

    const nameSpan = document.createElement('span');
    nameSpan.className = 'char-item-name';
    nameSpan.textContent = char.name;

    left.appendChild(badge);
    left.appendChild(nameSpan);

    const openBtn = document.createElement('button');
    openBtn.className = `char-open-btn${isOpen ? ' is-open' : ''}`;
    openBtn.textContent = isOpen ? t('已开') : t('打开');
    openBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.openCharIds.has(char.id)) window.rpApi.closePet(char.id);
      else window.rpApi.openPet(char.id);
    });

    item.addEventListener('click', () => selectCharacter(char.id));
    item.appendChild(left);
    item.appendChild(openBtn);
    el.charList.appendChild(item);
  }
  el.btnOpenSettings.classList.toggle('active', state.activeView === 'settings');
}

function renderViewSwitch() {
  const isSettings = state.activeView === 'settings';
  el.viewChar.classList.toggle('hidden', isSettings);
  el.viewSettings.classList.toggle('hidden', !isSettings);

  el.tabMessages.classList.toggle('active', state.activeSubTab === 'messages');
  el.tabProfile.classList.toggle('active', state.activeSubTab === 'profile');
  el.subMessages.classList.toggle('hidden', state.activeSubTab !== 'messages');
  el.subProfile.classList.toggle('hidden', state.activeSubTab !== 'profile');
}

function renderCharHeaderAndProfile() {
  const char = getSelectedChar();
  if (!char) {
    el.activeCharTitle.textContent = t('角色');
    return;
  }
  el.activeCharTitle.textContent = char.name;
  const isOpen = state.openCharIds.has(char.id);
  el.btnTogglePet.textContent = isOpen ? t('关闭') : t('打开');
  el.btnTogglePet.classList.toggle('btn-primary', !isOpen);

  el.editName.value = char.name || '';
  fillKaomojiSelect(el.editDefaultKaomoji, char.defaultKaomoji || '01');
  el.editCharPrompt.value = char.characterPrompt || '';
  el.editUserPrompt.value = char.userPrompt || '';
  el.editModelOverride.value = char.modelOverride || '';
  el.editProactive.checked = char.proactiveEnabled !== false;
  el.editProactiveMin.value = char.proactiveMinutes || 5;
}

function formatPromptSnapshot(snap) {
  if (!snap) return t('暂无 Prompt');
  const isEn = window.rpI18n.getLang() === 'en';
  const win = snap.contextInfo && snap.contextInfo.activeWindow;
  const winStr = win && (win.processName || win.title)
    ? `${win.processName || ''} — ${win.title || ''}`
    : (isEn ? '(none)' : '（无）');
  const ocrStr = (snap.contextInfo && snap.contextInfo.screenText) || (isEn ? '(none)' : '（无）');
  const msgsText = (snap.messages || [])
    .map((m, i) => `[${i + 1}] ${m.role}: ${m.content}`)
    .join('\n') || (isEn ? '(none)' : '（无）');

  return [
    isEn ? '=== Context ===' : '=== 实时抓取上下文 ===',
    `${isEn ? 'Window: ' : '窗口：'}${winStr}`,
    `OCR: ${ocrStr}`,
    '',
    '=== System Prompt ===',
    snap.systemPrompt || '',
    '',
    `=== Messages (${(snap.messages || []).length}) ===`,
    msgsText
  ].join('\n');
}

function renderPromptBox(snap) {
  if (!snap) {
    el.promptMeta.textContent = t('实际 Prompt');
    el.promptPreview.textContent = t('暂无 Prompt');
    return;
  }
  const timeStr = new Date(snap.timestamp || Date.now()).toLocaleTimeString();
  const tag = snap.isSent ? t('上次真实发送') : t('当前预览（尚未发送）');
  el.promptMeta.textContent = `${tag} · ${snap.model || ''} · ${timeStr}`;
  el.promptPreview.textContent = formatPromptSnapshot(snap);
}

async function refreshPromptBox() {
  const char = getSelectedChar();
  if (!char) return;
  const snap = await window.rpApi.getLastPrompt(char.id);
  renderPromptBox(snap);
}

function renderMessages() {
  const char = getSelectedChar();
  const msgs = state.history.messages || [];
  const isEn = window.rpI18n.getLang() === 'en';
  el.msgCountText.textContent = isEn
    ? `${msgs.length} msg${msgs.length === 1 ? '' : 's'}${state.history.summary ? ' · summary' : ''}`
    : `${msgs.length} 条${state.history.summary ? ' · 有摘要' : ''}`;
  el.summaryInput.value = state.history.summary || '';

  const isStreamingHere = char && state.streamingCharId === char.id;
  el.btnMgrSend.classList.toggle('hidden', Boolean(isStreamingHere));
  el.btnMgrStop.classList.toggle('hidden', !isStreamingHere);

  el.msgList.innerHTML = '';

  if (msgs.length === 0 && !isStreamingHere) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = t('暂无消息');
    el.msgList.appendChild(empty);
    return;
  }

  for (const m of msgs) {
    const card = document.createElement('div');
    card.className = `msg-card${m.role === 'user' ? ' is-user' : ''}`;

    const head = document.createElement('div');
    head.className = 'msg-card-head';

    const who = document.createElement('div');
    who.className = 'msg-who';
    who.textContent = m.role === 'assistant' ? (char ? char.name : t('角色')) : t('你');

    if (m.role === 'assistant' && m.kaomojiId) {
      const pill = document.createElement('span');
      pill.className = 'msg-kaomoji-pill';
      pill.textContent = kaomojiTextById(m.kaomojiId);
      who.appendChild(pill);
    }

    const actions = document.createElement('div');
    actions.className = 'msg-actions';

    if (state.editingMsgId !== m.id) {
      const btnEdit = document.createElement('button');
      btnEdit.className = 'btn btn-sm';
      btnEdit.textContent = t('编辑');
      btnEdit.addEventListener('click', () => {
        state.editingMsgId = m.id;
        renderMessages();
      });
      actions.appendChild(btnEdit);

      if (m.role === 'assistant') {
        if (m.promptLog) {
          const isExp = state.expandedPromptIds.has(m.id);
          const btnPrompt = document.createElement('button');
          btnPrompt.className = `btn btn-sm${isExp ? ' btn-primary' : ''}`;
          btnPrompt.textContent = 'Prompt';
          btnPrompt.addEventListener('click', () => {
            if (state.expandedPromptIds.has(m.id)) state.expandedPromptIds.delete(m.id);
            else state.expandedPromptIds.add(m.id);
            renderMessages();
          });
          actions.appendChild(btnPrompt);
        }

        const btnRegen = document.createElement('button');
        btnRegen.className = 'btn btn-sm';
        btnRegen.textContent = t('重说');
        btnRegen.addEventListener('click', async () => {
          if (!char) return;
          await window.rpApi.regenerateMessage(char.id, m.id);
        });
        actions.appendChild(btnRegen);
      }

      const btnDel = document.createElement('button');
      btnDel.className = 'btn btn-sm btn-danger-ghost';
      btnDel.textContent = t('删除');
      btnDel.addEventListener('click', async () => {
        if (!char) return;
        const msgIndex = msgs.findIndex((item) => item.id === m.id);
        const backup = { ...m };
        try {
          if (state.editingMsgId === m.id) state.editingMsgId = null;
          state.history = await window.rpApi.deleteMessage(char.id, m.id, msgIndex);
          renderMessages();
          showToast(t('已删除'), {
            actionLabel: t('撤销'),
            onAction: async () => {
              state.history = await window.rpApi.restoreMessage(char.id, backup, msgIndex);
              renderMessages();
              showToast(t('已恢复'));
            }
          });
        } catch (err) {
          showToast(err.message || t('生成失败'));
        }
      });
      actions.appendChild(btnDel);
    }

    head.appendChild(who);
    head.appendChild(actions);
    card.appendChild(head);

    if (state.editingMsgId === m.id) {
      const editor = document.createElement('div');
      editor.className = 'msg-editor';

      const ta = document.createElement('textarea');
      ta.className = 'field-textarea';
      ta.rows = 3;
      ta.value = m.content || '';
      editor.appendChild(ta);

      const bar = document.createElement('div');
      bar.className = 'msg-editor-bar';

      let kSelect = null;
      if (m.role === 'assistant') {
        kSelect = document.createElement('select');
        kSelect.className = 'field-select';
        kSelect.style.maxWidth = '240px';
        fillKaomojiSelect(kSelect, m.kaomojiId || '01');
        bar.appendChild(kSelect);
      } else {
        bar.appendChild(document.createElement('span'));
      }

      const rightBtns = document.createElement('div');
      rightBtns.style.display = 'flex';
      rightBtns.style.gap = '6px';

      const btnCancel = document.createElement('button');
      btnCancel.className = 'btn btn-sm';
      btnCancel.textContent = t('取消');
      btnCancel.addEventListener('click', () => {
        state.editingMsgId = null;
        renderMessages();
      });

      const btnSave = document.createElement('button');
      btnSave.className = 'btn btn-sm btn-primary';
      btnSave.textContent = t('保存');
      btnSave.addEventListener('click', async () => {
        if (!char) return;
        const patch = { content: ta.value.trim() };
        if (kSelect) patch.kaomojiId = kSelect.value;
        state.history = await window.rpApi.editMessage(char.id, m.id, patch);
        state.editingMsgId = null;
        renderMessages();
        showToast(t('已保存'));
      });

      rightBtns.appendChild(btnCancel);
      rightBtns.appendChild(btnSave);
      bar.appendChild(rightBtns);
      editor.appendChild(bar);
      card.appendChild(editor);
    } else {
      const body = document.createElement('div');
      body.className = 'msg-body';
      body.textContent = m.content;
      card.appendChild(body);
    }

    if (m.role === 'assistant' && m.promptLog && state.expandedPromptIds.has(m.id)) {
      const pWrap = document.createElement('div');
      pWrap.className = 'msg-prompt-wrap';

      const pHead = document.createElement('div');
      pHead.className = 'msg-prompt-head';
      const pTime = new Date(m.promptLog.timestamp || m.timestamp || Date.now()).toLocaleTimeString();
      const pLabel = document.createElement('span');
      pLabel.textContent = `${t('发送记录')} · ${m.promptLog.model || ''} · ${pTime}`;

      const btnCopy = document.createElement('button');
      btnCopy.className = 'btn btn-sm';
      btnCopy.textContent = t('复制');
      btnCopy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(formatPromptSnapshot(m.promptLog));
          showToast(t('已复制'));
        } catch {}
      });

      pHead.appendChild(pLabel);
      pHead.appendChild(btnCopy);

      const pre = document.createElement('pre');
      pre.className = 'context-preview prompt-preview';
      pre.textContent = formatPromptSnapshot(m.promptLog);

      pWrap.appendChild(pHead);
      pWrap.appendChild(pre);
      card.appendChild(pWrap);
    }

    el.msgList.appendChild(card);
  }

  if (isStreamingHere) {
    const card = document.createElement('div');
    card.className = 'msg-card';
    const head = document.createElement('div');
    head.className = 'msg-card-head';
    const who = document.createElement('div');
    who.className = 'msg-who';
    who.textContent = `${char.name} (${t('正在说…')})`;
    if (state.streamingKaomoji) {
      const pill = document.createElement('span');
      pill.className = 'msg-kaomoji-pill';
      pill.textContent = state.streamingKaomoji.kaomoji;
      who.appendChild(pill);
    }
    head.appendChild(who);
    const body = document.createElement('div');
    body.className = 'msg-body';
    body.textContent = state.streamingText || '…';
    card.appendChild(head);
    card.appendChild(body);
    el.msgList.appendChild(card);
  }

  el.msgList.scrollTop = el.msgList.scrollHeight;
}

function renderSettingsForm() {
  const s = state.settings;
  if (!s) return;

  el.setProvider.innerHTML = '';
  for (const p of state.providers) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    if (p.id === s.providerId) opt.selected = true;
    el.setProvider.appendChild(opt);
  }

  loadProviderFieldsIntoForm(s.providerId);
  el.setTemp.value = s.temperature ?? 0.82;
  el.setMaxTokens.value = s.maxTokens ?? 85;
  el.setDisableThinking.checked = s.disableThinking !== false;
  el.setCompressEnabled.checked = s.compressEnabled !== false;
  el.setCompressThreshold.value = s.compressThreshold ?? 24;
  el.setCompressKeep.value = s.compressKeepRecent ?? 10;
  el.setSenseWindow.checked = s.senseActiveWindow !== false;
  el.setSenseOcr.checked = Boolean(s.senseScreenOcr);
  el.setAutoOcr.checked = Boolean(s.autoOcrOnChat);
  el.setShortcutDir.value = s.shortcutDir || state.defaultShortcutDir || '';
  el.setTheme.value = s.theme || 'bw-light';
  el.setLang.value = s.lang || 'zh';
}

function loadProviderFieldsIntoForm(providerId) {
  const provider = state.providers.find((p) => p.id === providerId) || state.providers[0];
  const saved = (state.settings.profiles && state.settings.profiles[providerId]) || {};
  el.setUrl.value = saved.url !== undefined ? saved.url : (provider.defaultUrl || '');
  el.setApiKey.value = saved.apiKey || '';
  el.setModel.value = saved.model || '';
  el.setApiKey.placeholder = provider.keyOptional ? t('本地可留空') : t('请输入 API 密钥');
}

function readCurrentProviderFormConfig() {
  const providerId = el.setProvider.value;
  const provider = state.providers.find((p) => p.id === providerId) || state.providers[0];
  return {
    providerId,
    adapter: provider.adapter || 'openai',
    url: el.setUrl.value.trim(),
    apiKey: el.setApiKey.value.trim(),
    model: el.setModel.value.trim(),
    canListModels: Boolean(provider.canListModels),
    staticModels: provider.staticModels || []
  };
}

async function selectCharacter(charId) {
  state.selectedCharId = charId;
  state.activeView = 'char';
  state.editingMsgId = null;
  state.history = await window.rpApi.getHistory(charId);
  renderSidebar();
  renderViewSwitch();
  renderCharHeaderAndProfile();
  renderMessages();
  if (!el.promptBox.classList.contains('hidden')) {
    refreshPromptBox();
  }
}

async function saveCurrentChar() {
  const char = getSelectedChar();
  if (!char) return;
  await window.rpApi.updateCharacter(char.id, {
    name: el.editName.value.trim() || char.name,
    defaultKaomoji: el.editDefaultKaomoji.value,
    characterPrompt: el.editCharPrompt.value,
    userPrompt: el.editUserPrompt.value,
    modelOverride: el.editModelOverride.value.trim(),
    proactiveEnabled: el.editProactive.checked,
    proactiveMinutes: Math.max(1, Number(el.editProactiveMin.value) || 5)
  });
  showToast(t('已保存'));
}

async function saveCurrentSettings() {
  const providerId = el.setProvider.value;
  const profiles = {
    ...(state.settings.profiles || {}),
    [providerId]: {
      url: el.setUrl.value.trim(),
      apiKey: el.setApiKey.value.trim(),
      model: el.setModel.value.trim()
    }
  };
  const next = await window.rpApi.saveSettings({
    lang: el.setLang.value,
    providerId,
    profiles,
    temperature: Math.max(0, Math.min(2, Number(el.setTemp.value) || 0.82)),
    maxTokens: Math.max(30, Math.min(1024, Number(el.setMaxTokens.value) || 85)),
    disableThinking: el.setDisableThinking.checked,
    compressEnabled: el.setCompressEnabled.checked,
    compressThreshold: Math.max(8, Number(el.setCompressThreshold.value) || 24),
    compressKeepRecent: Math.max(4, Number(el.setCompressKeep.value) || 10),
    senseActiveWindow: el.setSenseWindow.checked,
    senseScreenOcr: el.setSenseOcr.checked,
    autoOcrOnChat: el.setAutoOcr.checked,
    shortcutDir: el.setShortcutDir.value.trim(),
    theme: el.setTheme.value
  });
  state.settings = next;
  applyLanguage(next.lang);
  showToast(t('已保存'));
}

function twoStepConfirm(buttonEl, key, confirmLabel, onConfirm) {
  if (state.confirmState && state.confirmState.key === key) {
    clearTimeout(state.confirmState.timer);
    state.confirmState = null;
    onConfirm();
    return;
  }
  const origText = buttonEl.textContent;
  buttonEl.textContent = confirmLabel;
  const timer = setTimeout(() => {
    buttonEl.textContent = origText;
    if (state.confirmState && state.confirmState.key === key) {
      state.confirmState = null;
    }
  }, 3500);
  state.confirmState = { key, timer };
}

// ── Event Wiring ──

el.btnLangToggle.addEventListener('click', async () => {
  const nextLang = window.rpI18n.getLang() === 'en' ? 'zh' : 'en';
  state.settings = await window.rpApi.saveSettings({ lang: nextLang });
  applyLanguage(nextLang);
});

el.setLang.addEventListener('change', async () => {
  const nextLang = el.setLang.value;
  state.settings = await window.rpApi.saveSettings({ lang: nextLang });
  applyLanguage(nextLang);
});

el.creditLink.addEventListener('click', (e) => {
  e.preventDefault();
  const url = el.creditLink.dataset.url || t('credit.url');
  if (url) window.rpApi.openExternal(url);
});

el.btnNewChar.addEventListener('click', async () => {
  const created = await window.rpApi.createCharacter({
    name: `${t('新角色')} ${state.characters.length + 1}`,
    defaultKaomoji: '01'
  });
  state.characters.push(created);
  state.activeSubTab = 'profile';
  await selectCharacter(created.id);
  el.editName.focus();
  showToast(t('已创建新角色'));
});

el.btnOpenSettings.addEventListener('click', () => {
  state.activeView = 'settings';
  renderSidebar();
  renderViewSwitch();
  renderSettingsForm();
});

el.btnPickShortcutDir.addEventListener('click', async () => {
  const picked = await window.rpApi.pickShortcutDir();
  if (picked) {
    el.setShortcutDir.value = picked;
    await saveCurrentSettings();
  }
});

el.btnOpenShortcutDir.addEventListener('click', async () => {
  const dir = el.setShortcutDir.value.trim() || state.defaultShortcutDir;
  if (dir) await window.rpApi.openFolder(dir);
});

el.btnCreateMgrShortcut.addEventListener('click', async () => {
  const dirInput = el.setShortcutDir.value.trim() || state.defaultShortcutDir;
  const res = await window.rpApi.createShortcuts('__manager__', dirInput);
  if (res && res.ok) {
    const dir = res.targetDir || dirInput;
    el.shortcutStatus.textContent = dir;
    showToast(dir, {
      actionLabel: t('打开文件夹'),
      onAction: () => { if (res.targetDir) window.rpApi.openFolder(res.targetDir); },
      duration: 8000
    });
  } else {
    el.shortcutStatus.textContent = (res && res.error) || t('生成失败');
  }
});

el.tabMessages.addEventListener('click', () => {
  state.activeSubTab = 'messages';
  renderViewSwitch();
});

el.tabProfile.addEventListener('click', () => {
  state.activeSubTab = 'profile';
  renderViewSwitch();
});

el.btnTogglePet.addEventListener('click', () => {
  const char = getSelectedChar();
  if (!char) return;
  if (state.openCharIds.has(char.id)) window.rpApi.closePet(char.id);
  else window.rpApi.openPet(char.id);
});

el.btnLookScreenMgr.addEventListener('click', () => {
  const char = getSelectedChar();
  if (!char) return;
  window.rpApi.lookScreen(char.id);
});

el.btnToggleSummary.addEventListener('click', () => {
  el.summaryBox.classList.toggle('hidden');
});

el.btnTogglePrompt.addEventListener('click', async () => {
  const willOpen = el.promptBox.classList.contains('hidden');
  el.promptBox.classList.toggle('hidden', !willOpen);
  if (willOpen) await refreshPromptBox();
});

el.btnRefreshPrompt.addEventListener('click', refreshPromptBox);

el.btnCopyPrompt.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(el.promptPreview.textContent || '');
    showToast(t('已复制'));
  } catch {
    showToast(t('复制失败'));
  }
});

el.btnSaveSummary.addEventListener('click', async () => {
  const char = getSelectedChar();
  if (!char) return;
  state.history = await window.rpApi.updateSummary(char.id, el.summaryInput.value);
  renderMessages();
  showToast(t('已保存'));
});

el.btnCompressNow.addEventListener('click', async () => {
  const char = getSelectedChar();
  if (!char) return;
  showToast(t('正在压缩…'));
  const res = await window.rpApi.compressNow(char.id);
  if (res && res.compressed) showToast(`${t('压缩')} ${res.compressedCount}`);
  else showToast(t('当前消息还不多'));
});

el.btnClearMsgs.addEventListener('click', () => {
  const char = getSelectedChar();
  if (!char) return;
  twoStepConfirm(el.btnClearMsgs, `clear_${char.id}`, t('确认清空'), async () => {
    el.btnClearMsgs.textContent = t('清空');
    state.history = await window.rpApi.clearHistory(char.id);
    renderMessages();
    showToast(t('已清空'));
  });
});

async function sendFromManager() {
  const char = getSelectedChar();
  const text = el.mgrChatInput.value.trim();
  if (!char || !text) return;
  el.mgrChatInput.value = '';
  await window.rpApi.sendMessage(char.id, text);
}

el.btnMgrSend.addEventListener('click', sendFromManager);
el.btnMgrStop.addEventListener('click', () => {
  const char = getSelectedChar();
  if (char) window.rpApi.stopStream(char.id);
});

el.mgrChatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendFromManager();
  }
});

el.btnSaveChar.addEventListener('click', saveCurrentChar);

el.btnCreateCharShortcut.addEventListener('click', async () => {
  const char = getSelectedChar();
  if (!char) return;
  await saveCurrentChar();
  const dirInput = (state.settings && state.settings.shortcutDir) || state.defaultShortcutDir;
  const res = await window.rpApi.createShortcuts(char.id, dirInput);
  if (res && res.ok) {
    const dir = res.targetDir || dirInput;
    showToast(dir, {
      actionLabel: t('打开文件夹'),
      onAction: () => { if (res.targetDir) window.rpApi.openFolder(res.targetDir); },
      duration: 8000
    });
  } else {
    showToast((res && res.error) || t('生成失败'));
  }
});

el.btnDeleteChar.addEventListener('click', () => {
  const char = getSelectedChar();
  if (!char) return;
  twoStepConfirm(el.btnDeleteChar, `del_${char.id}`, t('确认删除'), async () => {
    el.btnDeleteChar.textContent = t('删除角色');
    const nextList = await window.rpApi.deleteCharacter(char.id);
    state.characters = nextList;
    if (nextList.length > 0) {
      await selectCharacter(nextList[0].id);
    } else {
      state.selectedCharId = null;
      state.history = { summary: '', messages: [] };
      renderSidebar();
      renderCharHeaderAndProfile();
      renderMessages();
    }
    showToast(t('角色已删除'));
  });
});

el.setProvider.addEventListener('change', () => {
  const prevId = state.settings.providerId;
  state.settings.profiles = state.settings.profiles || {};
  state.settings.profiles[prevId] = {
    url: el.setUrl.value.trim(),
    apiKey: el.setApiKey.value.trim(),
    model: el.setModel.value.trim()
  };
  state.settings.providerId = el.setProvider.value;
  loadProviderFieldsIntoForm(state.settings.providerId);
});

el.btnToggleKey.addEventListener('click', () => {
  const isPwd = el.setApiKey.type === 'password';
  el.setApiKey.type = isPwd ? 'text' : 'password';
  el.btnToggleKey.textContent = isPwd ? t('隐藏') : t('显示');
});

el.btnFetchModels.addEventListener('click', async () => {
  el.llmTestStatus.textContent = t('拉取中…');
  try {
    const cfg = readCurrentProviderFormConfig();
    const models = await window.rpApi.listModels(cfg);
    el.modelSuggestions.innerHTML = '';
    for (const m of models) {
      const opt = document.createElement('option');
      opt.value = m;
      el.modelSuggestions.appendChild(opt);
    }
    if (models.length > 0 && !el.setModel.value.trim()) {
      el.setModel.value = models[0];
    }
    el.llmTestStatus.textContent = `${models.length}`;
  } catch (err) {
    el.llmTestStatus.textContent = err.message || t('生成失败');
  }
});

el.btnTestLlm.addEventListener('click', async () => {
  el.llmTestStatus.textContent = t('测试中…');
  const cfg = readCurrentProviderFormConfig();
  const res = await window.rpApi.testLlm(cfg);
  if (res && res.ok) {
    el.llmTestStatus.textContent = `OK (${res.ms} ms)`;
  } else {
    el.llmTestStatus.textContent = (res && res.error) || t('生成失败');
  }
});

el.btnTestContext.addEventListener('click', async () => {
  el.contextPreview.classList.remove('hidden');
  el.contextPreview.textContent = t('读取中…');
  const res = await window.rpApi.testContext();
  const winLine = res.activeWindow && res.activeWindow.title
    ? `Window: ${res.activeWindow.processName} — ${res.activeWindow.title}`
    : 'Window: (none)';
  const ocrLine = res.ocr && res.ocr.ok
    ? `OCR (${res.ocr.linesCount}):\n${res.ocr.text || '(empty)'}`
    : `OCR error: ${(res.ocr && res.ocr.error) || 'unknown'}`;
  el.contextPreview.textContent = `${winLine}\n\n${ocrLine}`;
});

el.btnSaveSettings.addEventListener('click', saveCurrentSettings);
el.toastClose.addEventListener('click', hideToast);

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (state.activeView === 'settings') saveCurrentSettings();
    else if (state.activeSubTab === 'profile') saveCurrentChar();
  }
});

window.rpApi.onOpenChars((openIds) => {
  state.openCharIds = new Set(openIds || []);
  renderSidebar();
  renderCharHeaderAndProfile();
});

window.rpApi.onCharacters((list) => {
  state.characters = list || [];
  renderSidebar();
  renderCharHeaderAndProfile();
});

window.rpApi.onSettings((settings) => {
  state.settings = settings;
  if (settings && settings.theme) {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }
  if (settings && settings.lang && settings.lang !== window.rpI18n.getLang()) {
    applyLanguage(settings.lang);
  }
});

window.rpApi.onChatUpdated((payload) => {
  if (payload.charId === state.selectedCharId) {
    state.history = payload.history;
    renderMessages();
  }
});

window.rpApi.onPromptUpdated((payload) => {
  if (payload.charId === state.selectedCharId && !el.promptBox.classList.contains('hidden')) {
    renderPromptBox(payload.snapshot);
  }
});

window.rpApi.onStreamStart((payload) => {
  state.streamingCharId = payload.charId;
  state.streamingText = '';
  state.streamingKaomoji = payload.kaomoji || null;
  if (payload.charId === state.selectedCharId) renderMessages();
});

window.rpApi.onStreamKaomoji((payload) => {
  if (state.streamingCharId === payload.charId) {
    state.streamingKaomoji = payload.kaomoji;
    if (payload.charId === state.selectedCharId) renderMessages();
  }
});

window.rpApi.onStreamDelta((payload) => {
  if (state.streamingCharId === payload.charId) {
    state.streamingText = payload.fullText;
    if (payload.charId === state.selectedCharId) renderMessages();
  }
});

window.rpApi.onStreamEnd((payload) => {
  if (state.streamingCharId === payload.charId) {
    state.streamingCharId = null;
    state.streamingText = '';
    state.streamingKaomoji = null;
  }
  if (payload.charId === state.selectedCharId) {
    state.history = payload.history;
    renderMessages();
  }
});

window.rpApi.onStreamError((payload) => {
  if (state.streamingCharId === payload.charId) {
    state.streamingCharId = null;
    state.streamingText = '';
    state.streamingKaomoji = null;
  }
  if (payload.charId === state.selectedCharId) {
    renderMessages();
    showToast(payload.error || t('生成失败'));
  }
});

async function init() {
  const data = await window.rpApi.bootstrap();
  state.settings = data.settings;
  state.characters = data.characters || [];
  state.providers = data.providers || [];
  state.kaomojiList = data.kaomojiList || [];
  state.openCharIds = new Set(data.openCharIds || []);
  state.defaultShortcutDir = await window.rpApi.getDefaultShortcutDir();

  if (state.settings && state.settings.theme) {
    document.documentElement.setAttribute('data-theme', state.settings.theme);
  }

  applyLanguage((state.settings && state.settings.lang) || 'zh');
  renderSettingsForm();
  if (state.characters.length > 0) {
    await selectCharacter(state.characters[0].id);
  } else {
    renderSidebar();
    renderViewSwitch();
  }
}

init();
