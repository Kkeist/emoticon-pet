const { execFile } = require('child_process');
const path = require('path');

const GET_CONTEXT_PS1 = path.join(__dirname, '..', '..', 'scripts', 'get-context.ps1');
const OCR_SCREEN_PS1 = path.join(__dirname, '..', '..', 'scripts', 'ocr-screen.ps1');

const IGNORED_PROCESSES = new Set(['electron', 'emoticon-pet', 'emoticon pet']);

let lastExternalWindow = { processName: '', title: '', timestamp: 0 };
let lastScreenOcr = { text: '', linesCount: 0, timestamp: 0 };

function runPsScript(scriptPath, timeoutMs = 8000, extraArgs = []) {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, ...extraArgs],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve(null);
          return;
        }
        const lines = String(stdout).trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
          if (lines[i].startsWith('{')) {
            try {
              resolve(JSON.parse(lines[i]));
              return;
            } catch {}
          }
        }
        resolve(null);
      }
    );
  });
}

async function pollActiveWindow() {
  const res = await runPsScript(GET_CONTEXT_PS1, 4000);
  if (!res || !res.processName) return lastExternalWindow;
  const procLower = String(res.processName).toLowerCase();
  const title = String(res.title || '').trim();
  if (!IGNORED_PROCESSES.has(procLower) && title) {
    lastExternalWindow = {
      processName: res.processName,
      title,
      timestamp: Date.now()
    };
  }
  return lastExternalWindow;
}

function getCachedActiveWindow() {
  return lastExternalWindow;
}

async function captureScreenOcr(maxChars = 480, imagePath = '') {
  const extraArgs = imagePath ? ['-ImagePath', imagePath] : [];
  const res = await runPsScript(OCR_SCREEN_PS1, 15000, extraArgs);
  if (!res || !res.ok) {
    return {
      ok: false,
      error: (res && res.error) || '屏幕文字识别失败',
      text: '',
      linesCount: 0,
      timestamp: Date.now()
    };
  }
  const cleaned = String(res.text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim().replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, '$1'))
    .filter((line) => line.length >= 2)
    .join(' / ');

  const snippet = cleaned.length > maxChars ? cleaned.slice(0, maxChars) : cleaned;
  lastScreenOcr = {
    text: snippet,
    linesCount: Number(res.linesCount) || 0,
    timestamp: Date.now()
  };
  return { ok: true, ...lastScreenOcr };
}

function getCachedScreenOcr(maxAgeMs = 120000) {
  if (!lastScreenOcr.text) return null;
  if (Date.now() - lastScreenOcr.timestamp > maxAgeMs) return null;
  return lastScreenOcr;
}

module.exports = {
  pollActiveWindow,
  getCachedActiveWindow,
  captureScreenOcr,
  getCachedScreenOcr
};
