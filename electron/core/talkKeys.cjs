// The keys of `character-talk.json` ("mara@Chapters/04 - Ford.md"). On its own, because Novel moves them when a chapter is renamed.
/** The talks kept by number, now kept by file. A number without a chapter stays. @param {Record<string, any[]>} talks @param {string[]} paths the chapters in order */
const byFile = (talks, paths) => Object.fromEntries(Object.entries(talks).map(([k, list]) => { const [, id, n] = k.match(/^([^@]*)@(\d+)$/) || []; return [n && paths[Number(n) - 1] ? `${id}@${paths[Number(n) - 1]}` : k, list]; }));

module.exports = { byFile };
