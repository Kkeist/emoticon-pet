const { completeText } = require('./llm');

function shouldCompress(history, settings) {
  if (!settings || !settings.compressEnabled) return false;
  const threshold = Math.max(8, Number(settings.compressThreshold) || 24);
  const keepRecent = Math.max(4, Math.min(threshold - 2, Number(settings.compressKeepRecent) || 10));
  const msgs = (history && history.messages) || [];
  return msgs.length >= threshold && msgs.length > keepRecent;
}

async function compressHistory({ llmConfig, character, history, settings }) {
  const msgs = (history && history.messages) || [];
  const threshold = Math.max(8, Number(settings.compressThreshold) || 24);
  const keepRecent = Math.max(4, Math.min(threshold - 2, Number(settings.compressKeepRecent) || 10));

  if (msgs.length <= keepRecent) {
    return {
      compressed: false,
      summary: history.summary || '',
      messages: msgs
    };
  }

  const cutIndex = msgs.length - keepRecent;
  const older = msgs.slice(0, cutIndex);
  const kept = msgs.slice(cutIndex);

  const transcript = older
    .map((m) => `${m.role === 'assistant' ? character.name : '用户'}：${m.content}`)
    .join('\n');

  const systemPrompt = [
    '你是对话记忆整理助手。请把旧的「前情提要」与新增的早期对话合并压缩成一段简明摘要。',
    '要求：保留关键事件、约定、情绪变化、称呼与互动梗；控制在 180 字以内；只输出摘要正文，不要标题或解释。'
  ].join('\n');

  const userContent = [
    history.summary ? `【已有前情提要】\n${history.summary}` : '',
    `【待压缩对话】\n${transcript}`
  ].filter(Boolean).join('\n\n');

  const nextSummary = await completeText(llmConfig, {
    systemPrompt,
    messages: [{ role: 'user', content: userContent }],
    temperature: 0.3,
    maxTokens: 280,
    disableThinking: true
  });

  if (!nextSummary) {
    return {
      compressed: false,
      summary: history.summary || '',
      messages: msgs
    };
  }

  return {
    compressed: true,
    compressedCount: older.length,
    summary: nextSummary,
    messages: kept
  };
}

module.exports = {
  shouldCompress,
  compressHistory
};
