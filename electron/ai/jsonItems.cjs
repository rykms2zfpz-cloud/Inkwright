// Ideas one by one (ADR 177): reads an answer of the shape { "cards": [ {…}, {…} ] } while it is still being written, and hands over
// each object of a list as soon as its last bracket is there. Only for showing something early: what counts is the whole answer,
// checked against its schema, at the end.

/** @param {(item: any) => void} onItem @returns {{ push: (piece: string) => void, reset: () => void }} `reset`: the answer starts anew */
function itemReader(onItem) {
  let text = '', at = 0, depth = 0, from = -1, quoted = false, escaped = false;
  const reset = () => { text = ''; at = 0; depth = 0; from = -1; quoted = false; escaped = false; };
  return {
    reset,
    push(piece) {
      text += piece;
      for (; at < text.length; at++) {
        const ch = text[at];
        if (quoted) { if (escaped) escaped = false; else if (ch === '\\') escaped = true; else if (ch === '"') quoted = false; continue; }
        if (ch === '"') quoted = true;
        else if (ch === '{' || ch === '[') { depth++; if (ch === '{' && depth === 3) from = at; }
        else if (ch === '}' || ch === ']') {
          if (ch === '}' && depth === 3 && from >= 0) {
            let item;
            try { item = JSON.parse(text.slice(from, at + 1)); } catch { /* the whole answer will show what is wrong */ }
            from = -1;
            if (item) onItem(item);
          }
          depth--;
        }
      }
    },
  };
}

module.exports = { itemReader };
