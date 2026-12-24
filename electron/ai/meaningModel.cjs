// The small model behind search by meaning (ADR 146), run by Ollama. It writes nothing; it only turns text into numbers.
const ollama = require('./providers/ollama.cjs');

const MODEL = 'qwen3-embedding:0.6b';   // Apache 2.0, 639 MB
const MB = 639;
/** The model wants to be told that a text is a question; the passages go in as they are. @param {string} q */
const question = q => `Instruct: Given a question about a novel, find the passages where it happens or is described\nQuery:${q}`;

/** @param {{ name: string }[]} installed */
const installedIn = installed => installed.some(m => m.name === MODEL);

/**
 * Reading the whole novel uses the graphics card. A search (`cpu`) does not: loading this model there could push the writer out.
 * @param {string} host @param {{ cpu?: boolean, signal?: AbortSignal | undefined }} [o] @returns {import('../core/meaning.cjs').Embed}
 */
const embedder = (host, { cpu = false, signal } = {}) => (texts, kind) => ollama.embed(host, { model: MODEL, input: kind === 'question' ? texts.map(question) : texts, cpu, signal });

/** Gives the graphics card back. @param {string} host */
const release = host => ollama.embed(host, { model: MODEL, input: ['.'], keepAlive: 0 }).then(() => {}, () => {});

module.exports = { MODEL, MB, installedIn, embedder, release, question };
