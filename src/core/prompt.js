const { buildKaomojiPromptBlock } = require('./kaomoji');

function formatClock(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function buildSystemPrompt({ character, summary, contextInfo, kaomojiList }) {
  const parts = [];

  if (character.characterPrompt) {
    parts.push(`【角色设定 · ${character.name}】\n${character.characterPrompt.trim()}`);
  } else {
    parts.push(`【角色设定】你是 ${character.name}，正在桌面悬浮窗里陪伴用户进行简短自然的日常角色扮演对话。`);
  }

  if (character.userPrompt) {
    parts.push(`【与你对话的对象（用户设定）】\n${character.userPrompt.trim()}`);
  }

  parts.push(buildKaomojiPromptBlock(kaomojiList));

  const envLines = [`当前时间：${formatClock()}`];
  if (contextInfo && contextInfo.activeWindow && (contextInfo.activeWindow.title || contextInfo.activeWindow.processName)) {
    const appLabel = contextInfo.activeWindow.processName || '';
    const title = contextInfo.activeWindow.title || '';
    envLines.push(`用户当前正在使用的窗口：${appLabel}${title ? ` — ${title}` : ''}`);
  }
  if (contextInfo && contextInfo.screenText) {
    envLines.push(`用户屏幕刚识别到的文字片段：\n${contextInfo.screenText}`);
  }
  parts.push(`【桌面实时状态（可自然提及，不必每次硬提）】\n${envLines.join('\n')}`);

  if (summary && summary.trim()) {
    parts.push(`【前情提要（更早对话压缩）】\n${summary.trim()}`);
  }

  parts.push('【要求】直接以角色身份回 1 句短话（最多 30 字），口吻自然贴人设、留点暧昧张力；语气参考不要照抄；不替用户说话，不说教。');

  return parts.join('\n\n');
}

function buildPromptMessages(historyMessages) {
  return (historyMessages || [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && m.content)
    .map((m) => ({
      role: m.role,
      content: m.role === 'assistant' && m.kaomojiId
        ? `[e:${m.kaomojiId}] ${m.content}`
        : m.content
    }));
}

module.exports = {
  buildSystemPrompt,
  buildPromptMessages
};
