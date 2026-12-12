const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, desktopCapturer, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');

const { APP_NAME, APP_ID, WINDOW_DEFAULTS } = require('./src/core/constants');
const { createStore } = require('./src/core/store');
const { loadKaomojiList, getKaomojiById, createKaomojiStreamParser } = require('./src/core/kaomoji');
const { loadProviders, resolveProviderConfig, listModels, streamChat } = require('./src/core/llm');
const { buildSystemPrompt, buildPromptMessages } = require('./src/core/prompt');
const { shouldCompress, compressHistory } = require('./src/core/compress');
const { pollActiveWindow, getCachedActiveWindow, captureScreenOcr, getCachedScreenOcr } = require('./src/core/context');

app.setAppUserModelId(APP_ID);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

const dataDir = app.isPackaged
  ? path.join(app.getPath('userData'), 'data')
  : path.join(__dirname, 'user-data');

const store = createStore(dataDir);
const kaomojiList = loadKaomojiList();

let managerWin = null;
let tray = null;
let isQuitting = false;
const petWindows = new Map(); // charId -> BrowserWindow
const activeStreams = new Map(); // charId -> AbortController
const proactiveTimers = new Map(); // charId -> NodeJS.Timeout
const proactiveWaitingForUser = new Set(); // charId waiting for user poke/chat before next proactive
const lastPromptSnapshots = new Map(); // charId -> { timestamp, model, systemPrompt, messages, contextInfo, isSent }
let contextPollTimer = null;

function getIconPath(name = 'app.png') {
  const candidate = path.join(__dirname, 'assets', 'icons', name);
  return fs.existsSync(candidate) ? candidate : null;
}

function parseLaunchArgs(argv) {
  const args = Array.isArray(argv) ? argv : [];
  let charId = null;
  let openManager = false;
  for (const arg of args) {
    if (typeof arg !== 'string') continue;
    if (arg.startsWith('--char=')) {
      charId = arg.slice('--char='.length).trim();
    } else if (arg === '--manager') {
      openManager = true;
    }
  }
  return { charId, openManager };
}

function broadcast(channel, payload) {
  if (managerWin && !managerWin.isDestroyed()) {
    managerWin.webContents.send(channel, payload);
  }
  for (const win of petWindows.values()) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}

function sendToCharAndManager(charId, channel, payload) {
  if (managerWin && !managerWin.isDestroyed()) {
    managerWin.webContents.send(channel, payload);
  }
  const petWin = petWindows.get(charId);
  if (petWin && !petWin.isDestroyed()) {
    petWin.webContents.send(channel, payload);
  }
}

function getOpenCharIds() {
  return Array.from(petWindows.keys()).filter((id) => {
    const w = petWindows.get(id);
    return w && !w.isDestroyed();
  });
}

function syncOpenCharsState() {
  const openIds = getOpenCharIds();
  store.saveSettings({ openCharIds: openIds });
  broadcast('state:open-chars', openIds);
  rebuildTrayMenu();
  updateContextPolling();
}

function updateContextPolling() {
  const settings = store.loadSettings();
  const needPoll = settings.senseActiveWindow && getOpenCharIds().length > 0;
  if (needPoll && !contextPollTimer) {
    pollActiveWindow().catch(() => {});
    contextPollTimer = setInterval(() => {
      pollActiveWindow().catch(() => {});
    }, 4500);
  } else if (!needPoll && contextPollTimer) {
    clearInterval(contextPollTimer);
    contextPollTimer = null;
  }
}

function clampToWorkArea(x, y, width, height) {
  const display = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) });
  const wa = display.workArea;
  const minX = wa.x - Math.floor(width * 0.35);
  const maxX = wa.x + wa.width - Math.floor(width * 0.35);
  const minY = wa.y;
  const maxY = wa.y + wa.height - 64;
  return {
    x: Math.max(minX, Math.min(maxX, Math.round(x))),
    y: Math.max(minY, Math.min(maxY, Math.round(y)))
  };
}

function computeDefaultPetPos(index) {
  const wa = screen.getPrimaryDisplay().workArea;
  const offset = (index % 5) * 44;
  return {
    x: wa.x + wa.width - WINDOW_DEFAULTS.pet.width - 36 - offset,
    y: wa.y + wa.height - WINDOW_DEFAULTS.pet.height - 48 - offset * 2
  };
}

function setupProactiveTimer(charId) {
  clearProactiveTimer(charId);
  const char = store.getCharacter(charId);
  if (!char || !char.proactiveEnabled || !petWindows.has(charId)) return;
  const ms = Math.max(1, Number(char.proactiveMinutes) || 5) * 60 * 1000;
  const timer = setInterval(() => {
    const win = petWindows.get(charId);
    if (!win || win.isDestroyed() || activeStreams.has(charId)) return;
    if (proactiveWaitingForUser.has(charId)) return;
    if (win.isMinimized()) return;
    if (!win.isAlwaysOnTop() && !win.isFocused()) return;

    proactiveWaitingForUser.add(charId);
    win.moveTop();
    if (!win.isVisible()) win.showInactive();
    runProactiveComment(charId).catch(() => {});
  }, ms);
  proactiveTimers.set(charId, timer);
}

function resetProactiveCycle(charId) {
  proactiveWaitingForUser.delete(charId);
  if (petWindows.has(charId)) {
    setupProactiveTimer(charId);
  }
}

function clearProactiveTimer(charId) {
  const existing = proactiveTimers.get(charId);
  if (existing) {
    clearInterval(existing);
    proactiveTimers.delete(charId);
  }
}

function bringWindowToFront(win) {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.setAlwaysOnTop(true);
  win.moveTop();
  win.focus();
  setTimeout(() => {
    if (win && !win.isDestroyed()) win.setAlwaysOnTop(false);
  }, 180);
}

function openManagerWindow() {
  if (managerWin && !managerWin.isDestroyed()) {
    bringWindowToFront(managerWin);
    return managerWin;
  }

  const iconPath = getIconPath('app.png');
  managerWin = new BrowserWindow({
    width: WINDOW_DEFAULTS.manager.width,
    height: WINDOW_DEFAULTS.manager.height,
    minWidth: WINDOW_DEFAULTS.manager.minWidth,
    minHeight: WINDOW_DEFAULTS.manager.minHeight,
    title: APP_NAME,
    icon: iconPath || undefined,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  managerWin.loadFile(path.join(__dirname, 'src', 'ui', 'manager.html'));

  managerWin.on('close', (e) => {
    if (!isQuitting && getOpenCharIds().length > 0) {
      e.preventDefault();
      managerWin.hide();
    }
  });

  managerWin.on('closed', () => {
    managerWin = null;
  });

  return managerWin;
}

function popupPetContextMenu(win, charId) {
  if (!win || win.isDestroyed()) return;
  const isPinned = win.isAlwaysOnTop();
  const menu = Menu.buildFromTemplate([
    {
      label: '看屏幕',
      click: () => {
        resetProactiveCycle(charId);
        const hint = '（系统提示：结合刚看到的窗口或屏幕文字，自然说 1 句短话。）';
        runAssistantTurn(charId, { extraUserHint: hint, forceOcr: true }).catch(() => {});
      }
    },
    {
      label: '删除上一条',
      click: () => {
        const hist = store.loadHistory(charId);
        if (hist.messages.length > 0) {
          const last = hist.messages[hist.messages.length - 1];
          const updated = store.deleteMessage(charId, last.id, hist.messages.length - 1);
          sendToCharAndManager(charId, 'chat:updated', { charId, history: updated });
        }
      }
    },
    {
      label: '打开管理器',
      click: () => openManagerWindow()
    },
    {
      label: '置顶',
      type: 'checkbox',
      checked: isPinned,
      click: (item) => {
        if (!win.isDestroyed()) {
          win.setAlwaysOnTop(item.checked, item.checked ? 'floating' : 'normal');
        }
      }
    },
    { type: 'separator' },
    {
      label: '关闭',
      click: () => closePetWindow(charId)
    }
  ]);
  menu.popup({ window: win });
}

function openPetWindow(charId) {
  const char = store.getCharacter(charId);
  if (!char) return null;

  const existing = petWindows.get(charId);
  if (existing && !existing.isDestroyed()) {
    existing.show();
    existing.focus();
    return existing;
  }

  const pos = char.windowPos
    ? clampToWorkArea(char.windowPos.x, char.windowPos.y, WINDOW_DEFAULTS.pet.width, WINDOW_DEFAULTS.pet.height)
    : computeDefaultPetPos(petWindows.size);

  const win = new BrowserWindow({
    x: pos.x,
    y: pos.y,
    width: WINDOW_DEFAULTS.pet.width,
    height: WINDOW_DEFAULTS.pet.height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.setAlwaysOnTop(true, 'floating');
  win.loadFile(path.join(__dirname, 'src', 'ui', 'pet.html'), {
    query: { charId }
  });

  let savePosTimer = null;
  win.on('move', () => {
    if (savePosTimer) clearTimeout(savePosTimer);
    savePosTimer = setTimeout(() => {
      if (win.isDestroyed()) return;
      const [x, y] = win.getPosition();
      store.updateCharacter(charId, { windowPos: { x, y } });
    }, 300);
  });

  win.on('closed', () => {
    petWindows.delete(charId);
    clearProactiveTimer(charId);
    proactiveWaitingForUser.delete(charId);
    const ac = activeStreams.get(charId);
    if (ac) {
      ac.abort();
      activeStreams.delete(charId);
    }
    syncOpenCharsState();
  });

  petWindows.set(charId, win);
  setupProactiveTimer(charId);
  syncOpenCharsState();
  return win;
}

function closePetWindow(charId) {
  const win = petWindows.get(charId);
  if (win && !win.isDestroyed()) {
    win.close();
  }
}

function rebuildTrayMenu() {
  if (!tray) return;
  const chars = store.loadCharacters();
  const openIds = new Set(getOpenCharIds());

  const charItems = chars.map((c) => ({
    label: `${openIds.has(c.id) ? '● ' : '○ '}${c.name}`,
    click: () => {
      if (openIds.has(c.id)) closePetWindow(c.id);
      else openPetWindow(c.id);
    }
  }));

  const menu = Menu.buildFromTemplate([
    { label: '打开角色管理器', click: () => openManagerWindow() },
    { type: 'separator' },
    ...(charItems.length > 0 ? charItems : [{ label: '暂无角色', enabled: false }]),
    { type: 'separator' },
    {
      label: '全部关闭悬浮窗',
      enabled: openIds.size > 0,
      click: () => {
        for (const id of Array.from(openIds)) closePetWindow(id);
      }
    },
    {
      label: '退出',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  const iconPath = getIconPath('app.png');
  const icon = iconPath
    ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip(APP_NAME);
  tray.on('double-click', () => openManagerWindow());
  rebuildTrayMenu();
}

async function captureDesktopOcrSafe(maxChars = 480) {
  let tmpPng = '';
  try {
    const primary = screen.getPrimaryDisplay();
    const scale = primary.scaleFactor || 1;
    const physW = Math.round(primary.size.width * scale);
    const physH = Math.round(primary.size.height * scale);
    const targetW = Math.min(1920, physW);
    const targetH = Math.max(200, Math.round((targetW * physH) / Math.max(1, physW)));
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: targetW, height: targetH }
    });
    if (sources && sources.length > 0 && !sources[0].thumbnail.isEmpty()) {
      const pngBuf = sources[0].thumbnail.toPNG();
      if (pngBuf && pngBuf.length > 1024) {
        tmpPng = path.join(os.tmpdir(), `rp_cap_${process.pid}_${Date.now()}.png`);
        fs.writeFileSync(tmpPng, pngBuf);
        return await captureScreenOcr(maxChars, tmpPng);
      }
    }
  } catch {} finally {
    if (tmpPng) {
      try { fs.unlinkSync(tmpPng); } catch {}
    }
  }
  return captureScreenOcr(maxChars);
}

async function gatherContextForChat(settings, forceOcr = false) {
  const info = { activeWindow: null, screenText: '' };
  if (settings.senseActiveWindow) {
    await pollActiveWindow().catch(() => {});
    const cached = getCachedActiveWindow();
    if (cached && (cached.title || cached.processName)) {
      info.activeWindow = cached;
    }
  }
  if (forceOcr || (settings.senseScreenOcr && settings.autoOcrOnChat)) {
    const ocr = await captureDesktopOcrSafe(480);
    if (ocr && ocr.ok && ocr.text) {
      info.screenText = ocr.text;
    }
  } else if (settings.senseScreenOcr) {
    const cachedOcr = getCachedScreenOcr(90000);
    if (cachedOcr && cachedOcr.text) {
      info.screenText = cachedOcr.text;
    }
  }
  return info;
}

async function runAssistantTurn(charId, { extraUserHint = null, forceOcr = false, replaceMsgId = null } = {}) {
  const char = store.getCharacter(charId);
  if (!char) throw new Error('角色不存在');

  const prevAc = activeStreams.get(charId);
  if (prevAc) {
    prevAc.abort();
    activeStreams.delete(charId);
  }

  const ac = new AbortController();
  activeStreams.set(charId, ac);

  const settings = store.loadSettings();
  const llmConfig = resolveProviderConfig(settings, char.modelOverride);
  const history = store.loadHistory(charId);

  let promptMsgs = buildPromptMessages(history.messages);
  if (extraUserHint) {
    promptMsgs = [...promptMsgs, { role: 'user', content: extraUserHint }];
  }

  sendToCharAndManager(charId, 'chat:stream-start', {
    charId,
    kaomoji: getKaomojiById(char.defaultKaomoji || '01', kaomojiList),
    statusText: forceOcr ? '看屏幕中…' : '…'
  });

  const contextInfo = await gatherContextForChat(settings, forceOcr);
  if (ac.signal.aborted || activeStreams.get(charId) !== ac) {
    return { ok: false, cancelled: true };
  }

  const systemPrompt = buildSystemPrompt({
    character: char,
    summary: history.summary,
    contextInfo,
    kaomojiList
  });

  const promptSnapshot = {
    timestamp: Date.now(),
    model: llmConfig.model || '（默认自动）',
    systemPrompt,
    messages: promptMsgs,
    contextInfo,
    isSent: true
  };
  lastPromptSnapshots.set(charId, promptSnapshot);
  sendToCharAndManager(charId, 'chat:prompt-updated', { charId, snapshot: promptSnapshot });

  const parser = createKaomojiStreamParser(char.defaultKaomoji || '01', kaomojiList);
  let fullCleanText = '';

  return new Promise((resolve) => {
    streamChat(
      llmConfig,
      {
        systemPrompt,
        messages: promptMsgs,
        temperature: settings.temperature,
        maxTokens: settings.maxTokens,
        disableThinking: settings.disableThinking,
        signal: ac.signal
      },
      {
        onDelta: (chunk) => {
          const parsed = parser.push(chunk);
          if (parsed.kaomojiChanged) {
            sendToCharAndManager(charId, 'chat:stream-kaomoji', {
              charId,
              kaomoji: parsed.kaomojiChanged
            });
          }
          if (parsed.text) {
            fullCleanText += parsed.text;
            sendToCharAndManager(charId, 'chat:stream-delta', {
              charId,
              delta: parsed.text,
              fullText: fullCleanText
            });
          }
        },
        onDone: async () => {
          if (activeStreams.get(charId) === ac) activeStreams.delete(charId);
          const tail = parser.flush();
          if (tail.kaomojiChanged) {
            sendToCharAndManager(charId, 'chat:stream-kaomoji', {
              charId,
              kaomoji: tail.kaomojiChanged
            });
          }
          if (tail.text) {
            fullCleanText += tail.text;
          }
          const finalText = fullCleanText.trim();
          const finalKaomoji = parser.getCurrent();

          let updatedHist = store.loadHistory(charId);
          if (finalText) {
            if (replaceMsgId) {
              updatedHist = store.updateMessage(charId, replaceMsgId, {
                content: finalText,
                kaomojiId: finalKaomoji.id,
                promptLog: promptSnapshot,
                timestamp: Date.now()
              }) || updatedHist;
            } else {
              updatedHist = store.appendMessage(charId, {
                role: 'assistant',
                content: finalText,
                kaomojiId: finalKaomoji.id,
                promptLog: promptSnapshot
              }).history;
            }
          }

          sendToCharAndManager(charId, 'chat:stream-end', {
            charId,
            text: finalText,
            kaomoji: finalKaomoji,
            history: updatedHist
          });

          if (shouldCompress(updatedHist, settings)) {
            triggerCompression(charId).catch(() => {});
          }

          resolve({ ok: true, text: finalText, kaomoji: finalKaomoji });
        },
        onError: (errMsg) => {
          const isCurrent = activeStreams.get(charId) === ac;
          if (isCurrent) activeStreams.delete(charId);
          if (ac.signal.aborted && !isCurrent) {
            resolve({ ok: false, cancelled: true });
            return;
          }
          sendToCharAndManager(charId, 'chat:stream-error', {
            charId,
            error: errMsg
          });
          resolve({ ok: false, error: errMsg });
        }
      }
    );
  });
}

async function runProactiveComment(charId) {
  const settings = store.loadSettings();
  const hint = settings.senseActiveWindow
    ? '（系统提示：用户正在专心操作电脑，请结合你看到的窗口或屏幕内容，自然地主动搭一句简短的话，1-2 句即可。）'
    : '（系统提示：用户一阵子没说话了，请自然地主动搭一句简短的话，1-2 句即可。）';
  return runAssistantTurn(charId, {
    extraUserHint: hint,
    forceOcr: Boolean(settings.senseScreenOcr)
  });
}

async function triggerCompression(charId) {
  const char = store.getCharacter(charId);
  if (!char) return { compressed: false };
  const settings = store.loadSettings();
  const llmConfig = resolveProviderConfig(settings, char.modelOverride);
  const history = store.loadHistory(charId);
  const res = await compressHistory({ llmConfig, character: char, history, settings });
  if (res.compressed) {
    const saved = store.saveHistory(charId, {
      summary: res.summary,
      messages: res.messages
    });
    sendToCharAndManager(charId, 'chat:updated', {
      charId,
      history: saved,
      compressedCount: res.compressedCount
    });
  }
  return res;
}

// ── IPC Handlers ──

ipcMain.handle('bootstrap:get', (_e, charId) => {
  const settings = store.loadSettings();
  const characters = store.loadCharacters();
  const providers = loadProviders();
  const openCharIds = getOpenCharIds();
  if (charId) {
    const character = store.getCharacter(charId);
    const history = store.loadHistory(charId);
    return { settings, character, history, kaomojiList, openCharIds };
  }
  return { settings, characters, providers, kaomojiList, openCharIds };
});

ipcMain.handle('settings:save', (_e, patch) => {
  const next = store.saveSettings(patch);
  broadcast('state:settings', next);
  updateContextPolling();
  return next;
});

ipcMain.handle('llm:list-models', async (_e, overrideCfg) => {
  const settings = store.loadSettings();
  const cfg = overrideCfg || resolveProviderConfig(settings);
  return listModels(cfg);
});

ipcMain.handle('llm:test', async (_e, overrideCfg) => {
  const settings = store.loadSettings();
  const cfg = overrideCfg || resolveProviderConfig(settings);
  const start = Date.now();
  let reply = '';
  let errMsg = null;
  await streamChat(
    cfg,
    {
      systemPrompt: '只回复两个字：正常',
      messages: [{ role: 'user', content: '测试连接' }],
      temperature: 0.1,
      maxTokens: 16,
      disableThinking: true
    },
    {
      onDelta: (t) => { reply += t; },
      onError: (e) => { errMsg = e; }
    }
  );
  if (errMsg) return { ok: false, error: errMsg };
  return { ok: true, reply: reply.trim(), ms: Date.now() - start };
});

ipcMain.handle('char:create', (_e, input) => {
  const created = store.createCharacter(input);
  const list = store.loadCharacters();
  broadcast('state:characters', list);
  rebuildTrayMenu();
  return created;
});

ipcMain.handle('char:update', (_e, charId, patch) => {
  const updated = store.updateCharacter(charId, patch);
  const list = store.loadCharacters();
  broadcast('state:characters', list);
  if (petWindows.has(charId)) {
    setupProactiveTimer(charId);
    sendToCharAndManager(charId, 'char:updated', updated);
  }
  rebuildTrayMenu();
  return updated;
});

ipcMain.handle('char:delete', (_e, charId) => {
  closePetWindow(charId);
  const list = store.deleteCharacter(charId);
  broadcast('state:characters', list);
  rebuildTrayMenu();
  return list;
});

ipcMain.handle('pet:open', (_e, charId) => {
  openPetWindow(charId);
  return getOpenCharIds();
});

ipcMain.handle('pet:close', (_e, charId) => {
  closePetWindow(charId);
  return getOpenCharIds();
});

ipcMain.handle('pet:resize', (e, width, height) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win.isDestroyed()) return;
  const w = Math.max(260, Math.min(540, Math.round(width)));
  const h = Math.max(100, Math.min(460, Math.round(height)));
  win.setSize(w, h, false);
});

ipcMain.handle('pet:move-to', (e, x, y) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win.isDestroyed()) return;
  win.setPosition(Math.round(x), Math.round(y), false);
});

ipcMain.handle('pet:get-pos', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win.isDestroyed()) return [0, 0];
  return win.getPosition();
});

ipcMain.handle('pet:set-always-on-top', (e, flag) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win.isDestroyed()) return false;
  win.setAlwaysOnTop(Boolean(flag), flag ? 'floating' : 'normal');
  return Boolean(flag);
});

ipcMain.handle('pet:context-menu', (e, charId) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  popupPetContextMenu(win, charId);
});

ipcMain.handle('pet:delete-last', (_e, charId) => {
  const hist = store.loadHistory(charId);
  if (hist.messages.length === 0) return hist;
  const last = hist.messages[hist.messages.length - 1];
  const updated = store.deleteMessage(charId, last.id, hist.messages.length - 1);
  sendToCharAndManager(charId, 'chat:updated', { charId, history: updated });
  return updated;
});

ipcMain.handle('manager:open', () => {
  openManagerWindow();
  return true;
});

ipcMain.handle('chat:get-history', (_e, charId) => {
  return store.loadHistory(charId);
});

ipcMain.handle('chat:get-last-prompt', (_e, charId) => {
  const existing = lastPromptSnapshots.get(charId);
  if (existing) return existing;
  const char = store.getCharacter(charId);
  if (!char) return null;
  const settings = store.loadSettings();
  const llmConfig = resolveProviderConfig(settings, char.modelOverride);
  const history = store.loadHistory(charId);
  const contextInfo = {
    activeWindow: settings.senseActiveWindow ? getCachedActiveWindow() : null,
    screenText: settings.senseScreenOcr ? ((getCachedScreenOcr(300000) || {}).text || '') : ''
  };
  const systemPrompt = buildSystemPrompt({
    character: char,
    summary: history.summary,
    contextInfo,
    kaomojiList
  });
  return {
    timestamp: Date.now(),
    model: llmConfig.model || '（默认自动）',
    systemPrompt,
    messages: buildPromptMessages(history.messages),
    contextInfo,
    isSent: false
  };
});

ipcMain.handle('chat:send', async (_e, charId, text) => {
  const clean = String(text || '').trim();
  if (!clean) return { ok: false, error: '消息不能为空' };
  resetProactiveCycle(charId);
  const { history } = store.appendMessage(charId, { role: 'user', content: clean });
  sendToCharAndManager(charId, 'chat:updated', { charId, history });
  return runAssistantTurn(charId);
});

ipcMain.handle('chat:poke', async (_e, charId) => {
  resetProactiveCycle(charId);
  const settings = store.loadSettings();
  const hint = '（系统提示：用户戳了戳你让你说话，请自然回应 1 句短话。）';
  return runAssistantTurn(charId, {
    extraUserHint: hint,
    forceOcr: Boolean(settings.senseScreenOcr)
  });
});

ipcMain.handle('chat:look-screen', async (_e, charId) => {
  resetProactiveCycle(charId);
  const hint = '（系统提示：结合用户当前窗口和屏幕文字，自然说 1 句短话。）';
  return runAssistantTurn(charId, { extraUserHint: hint, forceOcr: true });
});

ipcMain.handle('chat:stop', (_e, charId) => {
  const ac = activeStreams.get(charId);
  if (ac) {
    ac.abort();
    activeStreams.delete(charId);
  }
  return true;
});

ipcMain.handle('chat:edit-message', (_e, charId, msgId, patch) => {
  const updated = store.updateMessage(charId, msgId, patch);
  if (updated) {
    sendToCharAndManager(charId, 'chat:updated', { charId, history: updated });
  }
  return updated;
});

ipcMain.handle('chat:delete-message', (_e, charId, msgId, fallbackIndex) => {
  const ac = activeStreams.get(charId);
  if (ac) {
    ac.abort();
    activeStreams.delete(charId);
  }
  const updated = store.deleteMessage(charId, msgId, fallbackIndex);
  sendToCharAndManager(charId, 'chat:updated', { charId, history: updated });
  return updated;
});

ipcMain.handle('chat:restore-message', (_e, charId, msg, index) => {
  const updated = store.restoreMessage(charId, msg, index);
  sendToCharAndManager(charId, 'chat:updated', { charId, history: updated });
  return updated;
});

ipcMain.handle('chat:regenerate', async (_e, charId, msgId) => {
  const hist = store.loadHistory(charId);
  const idx = hist.messages.findIndex((m) => m.id === msgId);
  if (idx === -1) return { ok: false, error: '未找到该条消息' };
  const target = hist.messages[idx];
  if (target.role !== 'assistant') return { ok: false, error: '只能重说角色回复' };

  // Keep messages before this assistant reply to regenerate in context
  const trimmed = {
    summary: hist.summary,
    messages: hist.messages.slice(0, idx)
  };
  store.saveHistory(charId, trimmed);
  sendToCharAndManager(charId, 'chat:updated', { charId, history: trimmed });
  return runAssistantTurn(charId);
});

ipcMain.handle('chat:clear', (_e, charId) => {
  const cleared = store.clearHistory(charId);
  sendToCharAndManager(charId, 'chat:updated', { charId, history: cleared });
  return cleared;
});

ipcMain.handle('chat:update-summary', (_e, charId, summary) => {
  const updated = store.updateSummary(charId, summary);
  sendToCharAndManager(charId, 'chat:updated', { charId, history: updated });
  return updated;
});

ipcMain.handle('chat:compress-now', async (_e, charId) => {
  return triggerCompression(charId);
});

ipcMain.handle('context:test', async () => {
  const win = await pollActiveWindow();
  const ocr = await captureDesktopOcrSafe(480);
  return { activeWindow: win, ocr };
});

function getDefaultShortcutDir() {
  return path.join(app.getPath('desktop'), 'emoticon-pet');
}

ipcMain.handle('shortcuts:get-default-dir', () => {
  return getDefaultShortcutDir();
});

ipcMain.handle('shortcuts:pick-dir', async () => {
  const res = await dialog.showOpenDialog(managerWin || undefined, {
    title: '选择快捷方式存放文件夹',
    defaultPath: store.loadSettings().shortcutDir || getDefaultShortcutDir(),
    properties: ['openDirectory', 'createDirectory']
  });
  if (res.canceled || !res.filePaths || res.filePaths.length === 0) return null;
  return res.filePaths[0];
});

ipcMain.handle('shortcuts:create', async (_e, charId, customDir) => {
  const scriptPath = path.join(__dirname, 'scripts', 'create-shortcuts.ps1');
  if (!fs.existsSync(scriptPath)) {
    return { ok: false, error: '快捷方式脚本不存在' };
  }
  const targetDir = (customDir && String(customDir).trim()) || store.loadSettings().shortcutDir || getDefaultShortcutDir();
  const args = ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-TargetDir', targetDir];
  if (charId) args.push('-CharId', String(charId));
  if (app.isPackaged) args.push('-ExePath', process.execPath);
  return new Promise((resolve) => {
    execFile('powershell.exe', args, { timeout: 15000, windowsHide: true }, (err, stdout) => {
      if (err) {
        resolve({ ok: false, error: err.message });
        return;
      }
      const trimmed = String(stdout || '').trim();
      try {
        resolve(JSON.parse(trimmed));
      } catch {
        resolve({ ok: true, targetDir, output: trimmed });
      }
    });
  });
});

ipcMain.handle('shell:open-folder', async (_e, folderPath) => {
  if (!folderPath) return false;
  const err = await shell.openPath(String(folderPath));
  return !err;
});

ipcMain.handle('shell:open-external', async (_e, url) => {
  const safe = String(url || '').trim();
  if (!/^https:\/\//i.test(safe)) return false;
  await shell.openExternal(safe);
  return true;
});

// ── App Lifecycle ──

app.on('second-instance', (_event, argv) => {
  const { charId, openManager } = parseLaunchArgs(argv);
  if (charId) {
    openPetWindow(charId);
  } else if (openManager || !managerWin) {
    openManagerWindow();
  } else {
    openManagerWindow();
  }
});

app.whenReady().then(() => {
  createTray();
  const { charId, openManager } = parseLaunchArgs(process.argv);
  if (charId) {
    openPetWindow(charId);
  } else if (openManager) {
    openManagerWindow();
  } else {
    openManagerWindow();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  if (contextPollTimer) clearInterval(contextPollTimer);
  for (const timer of proactiveTimers.values()) clearInterval(timer);
});

app.on('window-all-closed', () => {
  // Keep alive in tray if not explicitly quitting
  if (isQuitting) app.quit();
});
