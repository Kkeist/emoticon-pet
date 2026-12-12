const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const { createStore } = require('../src/core/store');
const { loadKaomojiList } = require('../src/core/kaomoji');
const { loadProviders } = require('../src/core/llm');

const previewDir = path.join(__dirname, '..', '预览', '发布核验');
fs.mkdirSync(previewDir, { recursive: true });

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emoticon-pet-preview-'));
const store = createStore(tmpDataDir);
const kaomojiList = loadKaomojiList();
const providers = loadProviders();

store.appendMessage('seagull', { role: 'user', content: '你在看什么？' });
store.appendMessage('seagull', {
  role: 'assistant',
  kaomojiId: '01',
  content: '盯着你手里的薯条，能分我一根吗？',
  promptLog: {
    timestamp: Date.now(),
    model: 'qwen2.5-7b-instruct-uncensored',
    systemPrompt: '【角色设定 · 一只海鸥】\n喜欢吃薯条。',
    messages: [{ role: 'user', content: '你在看什么？' }],
    contextInfo: { activeWindow: { processName: 'Code', title: 'main.js' }, screenText: 'french fries menu' }
  }
});

const openCharIds = ['seagull'];

ipcMain.handle('bootstrap:get', (_e, charId) => {
  const settings = store.loadSettings();
  const characters = store.loadCharacters();
  if (charId) {
    return { settings, character: store.getCharacter(charId), history: store.loadHistory(charId), kaomojiList, openCharIds };
  }
  return { settings, characters, providers, kaomojiList, openCharIds };
});
ipcMain.handle('settings:save', (_e, patch) => store.saveSettings(patch));
ipcMain.handle('chat:get-history', (_e, charId) => store.loadHistory(charId));
ipcMain.handle('chat:get-last-prompt', () => store.loadHistory('seagull').messages[1].promptLog);
ipcMain.handle('shortcuts:get-default-dir', () => path.join(app.getPath('desktop'), 'emoticon-pet'));
ipcMain.handle('pet:resize', () => {});
ipcMain.handle('pet:move-to', () => {});
ipcMain.handle('pet:get-pos', () => [0, 0]);
ipcMain.handle('pet:set-always-on-top', (_e, f) => Boolean(f));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function capture(win, filename) {
  await wait(350);
  const img = await win.webContents.capturePage();
  const outPath = path.join(previewDir, filename);
  fs.writeFileSync(outPath, img.toPNG());
  console.log('SAVED:', outPath);
}

app.whenReady().then(async () => {
  try {
    const mgr = new BrowserWindow({
      width: 960,
      height: 680,
      show: false,
      backgroundColor: '#ffffff',
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    });
    await mgr.loadFile(path.join(__dirname, '..', 'src', 'ui', 'manager.html'));
    await wait(450);
    // Expand per-message Prompt on seagull's reply
    await mgr.webContents.executeJavaScript(`
      const pBtn = Array.from(document.querySelectorAll('.msg-actions button')).find(b => b.textContent === 'Prompt');
      if (pBtn) pBtn.click();
    `);
    await capture(mgr, '01-中文-管理器与单条Prompt.png');

    await mgr.webContents.executeJavaScript(`document.getElementById('tabProfile').click();`);
    await capture(mgr, '02-中文-示例角色一只海鸥.png');

    await mgr.webContents.executeJavaScript(`
      document.getElementById('btnOpenSettings').click();
      setTimeout(() => {
        const sc = document.querySelector('#viewSettings .form-scroll');
        if (sc) sc.scrollTop = sc.scrollHeight;
      }, 60);
    `);
    await wait(120);
    await capture(mgr, '03-中文-设置与个人站标注.png');

    // Switch to English!
    await mgr.webContents.executeJavaScript(`document.getElementById('btnLangToggle').click();`);
    await wait(250);
    await capture(mgr, '04-英文-设置与个人站标注.png');

    await mgr.webContents.executeJavaScript(`
      document.querySelector('.char-item').click();
    `);
    await wait(250);
    await capture(mgr, '05-英文-管理器消息页.png');
    mgr.close();

    // Floating pet (ZH)
    const pet = new BrowserWindow({
      width: 456,
      height: 120,
      show: false,
      frame: false,
      backgroundColor: '#f0f0f0',
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    });
    store.saveSettings({ lang: 'zh' });
    await pet.loadFile(path.join(__dirname, '..', 'src', 'ui', 'pet.html'), { query: { charId: 'seagull' } });
    await wait(400);
    await capture(pet, '06-悬浮窗-一只海鸥.png');
    pet.close();
  } finally {
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
    app.quit();
  }
});
