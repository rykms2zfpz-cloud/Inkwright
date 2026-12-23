// A brief for a human cover designer (HANDOFF 6.5; ADR 091): what the book is, who may be on the cover, colours and the exact sizes, as pages to print or send.
const { escHTML } = require('./md.cjs');

/** What the brief knows of the story: only what a reader may know from the shop page. @param {any} novel */
function story(novel) {
  const values = novel.load('setup.json', null)?.values || {}, text = (/** @type {string} */ k) => String(values[k] || '').trim();
  return { genre: text('core.genre'), logline: text('core.logline') };
}

/**
 * @param {{ spec: any, dims: any, estimated: boolean, genre: string, logline: string, people: { name: string, age: string, appearance: string, picture?: string }[], picture?: string }} o
 * pictures are data addresses
 */
function html({ spec: s, dims: d, estimated, genre, logline, people, picture }) {
  const e = escHTML, inch = (/** @type {number} */ n) => `${+n.toFixed(3)} in (${(n * 25.4).toFixed(1)} mm)`;
  const row = (/** @type {string} */ k, /** @type {string} */ v) => (v ? `<tr><th>${e(k)}</th><td>${v}</td></tr>` : '');
  const part = (/** @type {string} */ t, /** @type {string} */ body) => (body ? `<section><h2>${e(t)}</h2>${body}</section>` : '');
  const text = (/** @type {string} */ t) => (String(t || '').trim() ? `<p>${e(String(t).trim()).replace(/\n/g, '<br/>')}</p>` : '');
  const colour = (/** @type {string} */ c, /** @type {string} */ what) => `<span class="colour"><i style="background:${/^#[0-9a-f]{6}$/i.test(c) ? c : '#888888'}"></i>${e(what)} ${e(c)}</span>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${e(`Cover brief: ${s.title}`)}</title><style>
@page{size:210mm 297mm;margin:18mm}body{font:11pt/1.45 "Segoe UI",sans-serif;color:#1c1a17;margin:0}h1{font-size:22pt;margin:0 0 2pt}h2{font-size:13pt;margin:16pt 0 4pt;border-bottom:1px solid #bbb}
p{margin:0 0 6pt}table{border-collapse:collapse}th{text-align:left;font-weight:600;padding:2pt 14pt 2pt 0;vertical-align:top;white-space:nowrap}td{padding:2pt 0}.who{display:flex;gap:12pt;margin:8pt 0;break-inside:avoid}
.who img{width:38mm;height:auto;border-radius:3mm}.idea{max-width:75mm;max-height:100mm}.colour{display:inline-flex;align-items:center;gap:5pt;margin-right:16pt}.colour i{width:16pt;height:16pt;border:1px solid #777;display:inline-block}.dim{color:#555;font-size:9.5pt}
</style></head><body><h1>${e(s.title || 'Untitled')}</h1><p>Brief for the cover${s.author ? `, by ${e(s.author)}` : ''}</p>
${part('The book', `<table>${row('Series', e([s.series, s.number && `book ${s.number}`].filter(Boolean).join(', ')))}${row('Genre', e(genre))}${row('Tagline', e(s.tagline))}</table>${text(logline)}`)}
${part('Idea for the picture', text(s.idea) + (picture ? `<p><img class="idea" src="${picture}" alt="Mood picture"/></p><p class="dim">A mood picture, not artwork to use or trace.</p>` : ''))}
${part('Who may be on it', people.map(p => `<div class="who">${p.picture ? `<img src="${p.picture}" alt=""/>` : ''}<div><b>${e(p.name)}</b>${p.age ? `, ${e(p.age)}` : ''}${text(p.appearance) || '<p class="dim">No look written down yet.</p>'}</div></div>`).join('') + (people.some(p => p.picture) ? '<p class="dim">The portraits were made by AI. They show how the author sees these people; please draw your own.</p>' : ''))}
${part('Colours and title', `<p>${colour(s.titleColor, 'Title')}${colour(s.accent, 'Accent')}</p><p>Title at the ${s.titlePosition === 'bottom' ? 'bottom' : 'top'}. It has to be readable about 100 pixels tall: that is its size in search results.</p>`)}
${part('Notes from the author', text(s.briefNotes))}
${part('Files and sizes', `<table>${row('E-book', '1600 × 2560 pixels, JPEG, RGB')}${d ? row('Paperback', `one PDF: back, spine and front, ${inch(d.width)} × ${inch(d.height)}`) + row('Trim size', `${d.trim.width} × ${d.trim.height} in, ${d.pages} pages${estimated ? ' (estimated)' : ''}, ${e(String(s.paper).replace('-', ' '))} paper`) + row('Spine', `${inch(d.spine)}${d.spineText ? '' : ', too thin for text'}`) + row('Bleed', `${inch(d.bleed)} on every outer edge`) + row('At 300 dpi', `${d.px.width} × ${d.px.height} pixels`) : row('Paperback', 'not decided yet')}</table>
<p class="dim">${estimated ? 'The page count is an estimate, and the spine changes with it: ask the author for the final number before finishing the paperback. ' : ''}Leave the lower right corner of the back free: KDP prints the barcode there. Please compare the sizes with KDP’s cover calculator.</p>`)}
${part('Back cover text', text(s.blurb))}
</body></html>`;
}

module.exports = { html, story };
