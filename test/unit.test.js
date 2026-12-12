const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { loadKaomojiList, createKaomojiStreamParser, parseKaomojiOnce, buildKaomojiPromptBlock } = require('../src/core/kaomoji');
const { createThinkStreamFilter, resolveProviderConfig } = require('../src/core/llm');
const { createStore } = require('../src/core/store');
const { buildSystemPrompt, buildPromptMessages } = require('../src/core/prompt');
const { shouldCompress } = require('../src/core/compress');
const { pollActiveWindow, captureScreenOcr } = require('../src/core/context');

function testKaomojiParser() {
  const list = loadKaomojiList();
  assert(list.length >= 20, 'kaomoji list should have at least 20 items');

  const p1 = createKaomojiStreamParser('01', list);
  const chunks = ['[', 'e:', '04', '] ', '想要', '薯条！'];
  let out = '';
  let lastK = null;
  for (const c of chunks) {
    const r = p1.push(c);
    if (r.kaomojiChanged) lastK = r.kaomojiChanged;
    out += r.text;
  }
  out += p1.flush().text;
  assert.strictEqual(lastK.id, '04');
  assert.strictEqual(out, '想要薯条！');

  const p2 = createKaomojiStreamParser('02', list);
  const out2 = p2.push('直接说话').text + p2.flush().text;
  assert.strictEqual(p2.getCurrent().id, '02');
  assert.strictEqual(out2, '直接说话');

  const p3 = createKaomojiStreamParser('01', list);
  let out3 = '';
  let k3 = null;
  for (const c of ['[04]', ' 给我一根']) {
    const r = p3.push(c);
    if (r.kaomojiChanged) k3 = r.kaomojiChanged;
    out3 += r.text;
  }
  out3 += p3.flush().text;
  assert.strictEqual(k3.id, '04');
  assert.strictEqual(out3, '给我一根');

  const once = parseKaomojiOnce('[e:02] 嘎嘎。', '01', list);
  assert.strictEqual(once.kaomojiId, '02');
  assert.strictEqual(once.cleanText, '嘎嘎。');

  const block = buildKaomojiPromptBlock(list);
  assert(block.includes('[e:编号]'));
  console.log('PASS: kaomoji parser');
}

function testThinkFilter() {
  const f = createThinkStreamFilter();
  const parts = ['<th', 'ink>internal', ' reasoning</thi', 'nk>[e:02] hi'];
  let out = '';
  for (const p of parts) out += f.push(p);
  out += f.flush();
  assert.strictEqual(out, '[e:02] hi');
  console.log('PASS: think stream filter');
}

function testStoreAndProviders() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emoticon-pet-test-'));
  try {
    const store = createStore(tmpDir);
    const presets = store.loadCharacters();
    assert.strictEqual(presets.length, 1, 'public preset should contain only the sample seagull');
    assert.strictEqual(presets[0].id, 'seagull');
    assert.strictEqual(presets[0].name, '一只海鸥');
    assert.strictEqual(presets[0].userPrompt, '');

    const created = store.createCharacter({ name: 'Test Pet', characterPrompt: 'p', userPrompt: 'u' });
    assert(store.getCharacter(created.id));
    store.updateCharacter(created.id, { name: 'Test Pet 2' });
    assert.strictEqual(store.getCharacter(created.id).name, 'Test Pet 2');

    const { message: m1 } = store.appendMessage(created.id, { role: 'user', content: 'hi' });
    const { message: m2 } = store.appendMessage(created.id, {
      role: 'assistant',
      content: 'fries?',
      kaomojiId: '01',
      promptLog: { model: 'local', systemPrompt: 'sys', messages: [] }
    });
    let hist = store.loadHistory(created.id);
    assert(hist.messages[1].promptLog && hist.messages[1].promptLog.systemPrompt === 'sys');

    hist = store.deleteMessage(created.id, m1.id);
    assert.strictEqual(hist.messages.length, 1);
    hist = store.restoreMessage(created.id, m1, 0);
    assert.strictEqual(hist.messages.length, 2);
    hist = store.deleteMessage(created.id, m2.id, 1);
    hist = store.deleteMessage(created.id, m1.id, 0);
    assert.strictEqual(hist.messages.length, 0);

    store.saveSettings({
      providerId: 'lmstudio',
      profiles: {
        lmstudio: { url: 'http://127.0.0.1:1234/v1', apiKey: '', model: 'local-model' },
        openai: { url: 'https://api.openai.com/v1', apiKey: 'sk-test-secret', model: 'gpt-4o-mini' }
      }
    });
    const s = store.loadSettings();
    const lmCfg = resolveProviderConfig(s);
    assert.strictEqual(lmCfg.apiKey, '');
    assert.strictEqual(lmCfg.model, 'local-model');

    assert.strictEqual(shouldCompress({ messages: new Array(24).fill({ role: 'user', content: 'a' }) }, s), true);
    assert.strictEqual(shouldCompress({ messages: new Array(10).fill({ role: 'user', content: 'a' }) }, s), false);

    store.deleteCharacter(created.id);
    assert.strictEqual(store.getCharacter(created.id), null);
    console.log('PASS: store, provider isolation, and compression trigger');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function testPromptBuilder() {
  const sys = buildSystemPrompt({
    character: { name: '一只海鸥', characterPrompt: '喜欢吃薯条。', userPrompt: '' },
    summary: '刚刚吃了两根薯条',
    contextInfo: {
      activeWindow: { processName: 'Code', title: 'app.js' },
      screenText: 'hello world'
    },
    kaomojiList: loadKaomojiList()
  });
  assert(sys.includes('一只海鸥'));
  assert(sys.includes('喜欢吃薯条'));
  assert(sys.includes('app.js'));
  assert(sys.includes('hello world'));
  assert(sys.includes('刚刚吃了两根薯条'));

  const msgs = buildPromptMessages([
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: '给我薯条', kaomojiId: '01' }
  ]);
  assert.strictEqual(msgs[1].content, '[e:01] 给我薯条');
  console.log('PASS: prompt builder');
}

async function testContextScripts() {
  await pollActiveWindow();
  const sampleImg = path.join(__dirname, '..', 'assets', 'icons', 'app.png');
  const ocr = await captureScreenOcr(200, sampleImg);
  assert.strictEqual(ocr.ok, true, `Windows local OCR should succeed: ${ocr.error || ''}`);
  console.log('PASS: active window & local Windows OCR');
}

(async () => {
  testKaomojiParser();
  testThinkFilter();
  testStoreAndProviders();
  testPromptBuilder();
  await testContextScripts();
  console.log('\nALL UNIT TESTS PASSED');
})().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
