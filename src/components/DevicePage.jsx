import { useEffect, useRef, useState } from 'react';
import { call } from '../api.js';

const IN = 96;   // CSS pixels in an inch
/** Turns the book's own page into columns, one per page: the same text area, fonts and rules as in the PDF or on the e-reader. @param {any} p */
const asPages = p => {
  const m = p.margin, w = p.width - m.inner - m.outer, h = p.height - m.top - m.bottom;
  return p.html.replace('</style>', () => `</style><style>html{overflow:hidden;background:#fff${p.points ? `;font-size:${p.points}pt` : ''}}
body{margin:${m.top}in 0 0 ${m.inner}in!important;width:${w}in;height:${h}in;column-width:${w}in;column-gap:${m.inner + m.outer}in;column-fill:auto}
figure.pic img{max-height:${h * 0.55}in!important}</style>`);
};

/**
 * The open chapter as a printed page or on an e-reader, one page at a time (ADR 140).
 * @param {{ rel: string, text: string, as: 'print' | 'reader' }} props text: the page is made anew when it changes
 */
export default function DevicePage({ rel, text, as }) {
  const [page, setPage] = useState(/** @type {any} */ (null)), [error, setError] = useState('');
  const [at, setAt] = useState(1), [of, setOf] = useState(0), [room, setRoom] = useState({ w: 0, h: 0 });
  const box = useRef(/** @type {HTMLDivElement | null} */ (null)), frame = useRef(/** @type {HTMLIFrameElement | null} */ (null));

  useEffect(() => {
    let on = true;
    call('book.page', rel, as).then(p => { if (on) { setPage({ ...p, doc: asPages(p), key: performance.now() }); setError(''); setAt(1); setOf(0); } }, e => { if (on) setError(e.message); });
    return () => { on = false; };
  }, [rel, as, text]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => setRoom({ w: el.clientWidth, h: el.clientHeight }));
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const step = page ? page.width * IN : 1;
  const count = async () => {
    const d = frame.current?.contentDocument;
    if (!d?.body) return;
    await d.fonts.ready;
    setOf(Math.max(1, Math.ceil((d.documentElement.scrollWidth - page.margin.inner * IN) / step - 0.01)));
  };
  useEffect(() => {
    const b = frame.current?.contentDocument?.body;
    // left pages have the wide margin on the right: the text moves over by the difference
    if (b && page) b.style.transform = `translateX(${-(at - 1) * step - (at % 2 ? 0 : (page.margin.inner - page.margin.outer) * IN)}px)`;
  }, [at, of, page, step]);

  const size = page && { w: page.width * IN, h: page.height * IN };
  const scale = size && room.w ? Math.max(0.3, Math.min(as === 'reader' ? 1.5 : 1.2, (room.w - 40) / size.w, (room.h - 40) / size.h)) : 1;
  const turn = (/** @type {number} */ by) => setAt(n => Math.min(of || 1, Math.max(1, n + by)));
  const keys = { ArrowRight: () => turn(1), PageDown: () => turn(1), ArrowLeft: () => turn(-1), PageUp: () => turn(-1), Home: () => setAt(1), End: () => setAt(of || 1) };
  return (
    <div className="device" role="group" aria-label={as === 'print' ? 'Printed page' : 'E-reader'} tabIndex={0} onKeyDown={e => { const go = keys[/** @type {keyof typeof keys} */ (e.key)]; if (go) { e.preventDefault(); go(); } }}>
      <div className="device-room" ref={box}>
        {error ? <p role="alert">{error}</p> : page && <div className={`device-frame ${as}`} style={{ width: size.w * scale, height: size.h * scale }}>
          <iframe key={page.key} ref={frame} title={`Page ${at}`} tabIndex={-1} sandbox="allow-same-origin" srcDoc={page.doc} onLoad={count} style={{ width: size.w, height: size.h, transform: `scale(${scale})` }} />
        </div>}
      </div>
      {page && !error && <div className="row device-turn">
        <button className="small" disabled={at <= 1} onClick={() => turn(-1)}>‹ Back</button>
        <span role="status">{of ? `Page ${at} of ${of}` : 'Laying out…'}</span>
        <button className="small" disabled={at >= of} onClick={() => turn(1)}>Next ›</button>
        <span className="muted small">{as === 'print' ? `${page.width}″ × ${page.height}″, as set on the Book page` : 'A 6-inch e-reader. Readers can change its font and size.'}</span>
      </div>}
    </div>
  );
}
