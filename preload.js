const { contextBridge, ipcRenderer } = require('electron');

function on(channel, handler) {
  const listener = (_event, payload) => handler(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('rpApi', {
  bootstrap: (charId) => ipcRenderer.invoke('bootstrap:get', charId),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  listModels: (cfg) => ipcRenderer.invoke('llm:list-models', cfg),
  testLlm: (cfg) => ipcRenderer.invoke('llm:test', cfg),

  createCharacter: (input) => ipcRenderer.invoke('char:create', input),
  updateCharacter: (charId, patch) => ipcRenderer.invoke('char:update', charId, patch),
  deleteCharacter: (charId) => ipcRenderer.invoke('char:delete', charId),

  openPet: (charId) => ipcRenderer.invoke('pet:open', charId),
  closePet: (charId) => ipcRenderer.invoke('pet:close', charId),
  resizePet: (w, h) => ipcRenderer.invoke('pet:resize', w, h),
  movePetTo: (x, y) => ipcRenderer.invoke('pet:move-to', x, y),
  getPetPos: () => ipcRenderer.invoke('pet:get-pos'),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('pet:set-always-on-top', flag),
  deleteLastMessage: (charId) => ipcRenderer.invoke('pet:delete-last', charId),
  openManager: () => ipcRenderer.invoke('manager:open'),

  getHistory: (charId) => ipcRenderer.invoke('chat:get-history', charId),
  getLastPrompt: (charId) => ipcRenderer.invoke('chat:get-last-prompt', charId),
  sendMessage: (charId, text) => ipcRenderer.invoke('chat:send', charId, text),
  pokePet: (charId) => ipcRenderer.invoke('chat:poke', charId),
  lookScreen: (charId) => ipcRenderer.invoke('chat:look-screen', charId),
  stopStream: (charId) => ipcRenderer.invoke('chat:stop', charId),
  editMessage: (charId, msgId, patch) => ipcRenderer.invoke('chat:edit-message', charId, msgId, patch),
  deleteMessage: (charId, msgId, fallbackIndex) => ipcRenderer.invoke('chat:delete-message', charId, msgId, fallbackIndex),
  restoreMessage: (charId, msg, index) => ipcRenderer.invoke('chat:restore-message', charId, msg, index),
  regenerateMessage: (charId, msgId) => ipcRenderer.invoke('chat:regenerate', charId, msgId),
  clearHistory: (charId) => ipcRenderer.invoke('chat:clear', charId),
  updateSummary: (charId, summary) => ipcRenderer.invoke('chat:update-summary', charId, summary),
  compressNow: (charId) => ipcRenderer.invoke('chat:compress-now', charId),

  testContext: () => ipcRenderer.invoke('context:test'),
  getDefaultShortcutDir: () => ipcRenderer.invoke('shortcuts:get-default-dir'),
  pickShortcutDir: () => ipcRenderer.invoke('shortcuts:pick-dir'),
  createShortcuts: (charId, customDir) => ipcRenderer.invoke('shortcuts:create', charId, customDir),
  openFolder: (folderPath) => ipcRenderer.invoke('shell:open-folder', folderPath),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),

  onOpenChars: (cb) => on('state:open-chars', cb),
  onCharacters: (cb) => on('state:characters', cb),
  onSettings: (cb) => on('state:settings', cb),
  onCharUpdated: (cb) => on('char:updated', cb),
  onStreamStart: (cb) => on('chat:stream-start', cb),
  onStreamKaomoji: (cb) => on('chat:stream-kaomoji', cb),
  onStreamDelta: (cb) => on('chat:stream-delta', cb),
  onStreamEnd: (cb) => on('chat:stream-end', cb),
  onStreamError: (cb) => on('chat:stream-error', cb),
  onChatUpdated: (cb) => on('chat:updated', cb),
  onPromptUpdated: (cb) => on('chat:prompt-updated', cb)
});
