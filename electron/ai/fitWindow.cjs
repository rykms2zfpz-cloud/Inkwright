// Keeps a prompt inside the model's memory window (ADR 129). Ollama cuts a prompt that is too long without a word, and what it drops is the beginning: the plan, the rules,
// the task. So Inkwright counts first, drops the oldest part of a conversation, then shortens the middle of the longest message with a mark the model can see, and says so.

/** Tokens of a text, estimated on the safe side. @param {unknown} text */
const estTokens = text => Math.ceil(String(text || '').length / 3.6);

const EXTRA = 64;   // the chat template around the messages
const MARK = '\n\n(… a part in the middle was left out here, because the whole is too long for this model. Do not guess what it said. …)\n\n';
/** @typedef {{ role: string, content: string }} Message */

/** Room kept free for the answer. @param {number} window @param {number} [answer] */
const reserve = (window, answer) => Math.min(answer || 4096, Math.floor(window / 2));

/** The start and the end of a text, cut at line ends. @param {string} text @param {number} max tokens */
function middleOut(text, max) {
  if (estTokens(text) <= max) return text;
  const room = Math.max(0, Math.floor((max - estTokens(MARK) - 1) * 3.6)), first = Math.floor(room * 0.55), last = room - first;
  const a = text.slice(0, first), b = last ? text.slice(-last) : '';
  const i = a.lastIndexOf('\n'), j = b.indexOf('\n');
  return `${i > first * 0.7 ? a.slice(0, i) : a}${MARK}${j >= 0 && j < last * 0.3 ? b.slice(j + 1) : b}`;
}

/**
 * The messages as they fit. `cut`: tokens left out of the prompt itself, `forgot`: older messages of the conversation that were dropped.
 * @param {Message[]} messages the instructions first, the new message last @param {number} window @param {number} [answer] tokens the answer may use
 * @returns {{ messages: Message[], cut: number, forgot: number }}
 */
function fitWindow(messages, window, answer) {
  const room = window - reserve(window, answer) - EXTRA;
  const size = (/** @type {Message[]} */ ms) => ms.reduce((n, m) => n + estTokens(m.content) + 6, 0);
  const list = messages.map(m => ({ ...m, content: String(m.content || '') }));
  let forgot = 0;
  while (size(list) > room && list.length > 2) { list.splice(1, 1); forgot++; }
  const before = size(list);
  // the task before the instructions: those are short, and nothing works without them
  for (const m of [list[list.length - 1], list[0]]) {
    const over = size(list) - room;
    if (m && over > 0) m.content = middleOut(m.content, Math.max(200, estTokens(m.content) - over));
  }
  return { messages: list, cut: Math.max(0, before - size(list)), forgot };
}

module.exports = { fitWindow, middleOut, estTokens };
