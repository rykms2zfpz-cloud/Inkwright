import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { chapter } from '../tour/tours.js';

/** The step's target, if it is on screen (a hidden panel counts as not open). @param {string} target */
function visible(target) {
  const el = document.querySelector(`[data-tour="${target}"]`);
  return el && el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0 ? el : null;
}

/**
 * The tour overlay (HANDOFF Part 16.2): dims the window except the step's target and shows a card next to it.
 * Enter/→ next, ← back, Esc ends. A step with `waitFor` moves on when the author does the thing
 * (the App dispatches `tour:<event>` on window).
 * @param {{ id: string, step: number, setView: (v: string) => void, onStep: (i: number) => void, onEnd: (done: boolean) => void }} props
 */
export default function Tour({ id, step, setView, onStep, onEnd }) {
  const ch = chapter(id);
  const s = ch?.steps[step];
  const [rect, setRect] = useState(/** @type {DOMRect | null} */ (null));
  const [found, setFound] = useState(-1);   // the step `rect` belongs to: until it is found, the last step's place is still shown
  const [missing, setMissing] = useState(false);
  const [cardH, setCardH] = useState(260);   // measured after render: long steps make the card taller
  const card = useRef(/** @type {HTMLDivElement | null} */ (null));
  const last = !!ch && step >= ch.steps.length - 1;

  const next = () => { if (last) onEnd(true); else onStep(step + 1); };
  const back = () => { if (step > 0) onStep(step - 1); };

  // switch view, then find the target (retry briefly while the view mounts)
  useEffect(() => {
    if (!s) return;
    if (s.view) setView(s.view);
    // ask the view to show a hidden part (the chapter slide-out in a narrow window, a collapsed side panel)
    const reveal = () => window.dispatchEvent(new CustomEvent('tour:reveal', { detail: s.target }));
    reveal();
    let tries = 0, timer = 0, follow = 20;
    // A page may be longer than the window, and may still load something above the target: scroll to it for the first
    // three seconds, until the author does something. The light stays on the target all the time.
    const place = (/** @type {Element} */ el) => {
      if (follow > 0) {
        follow--;
        const r = el.getBoundingClientRect(), tall = r.height > window.innerHeight * 0.8;
        el.scrollIntoView({ block: tall ? 'start' : r.top < 40 || r.bottom > window.innerHeight - 40 ? 'center' : 'nearest' });
      }
      const r = el.getBoundingClientRect();
      setRect(was => (was && was.top === r.top && was.left === r.left && was.width === r.width && was.height === r.height ? was : r));
    };
    const again = () => { const el = visible(s.target); if (el) place(el); };
    const hands = (/** @type {Event} */ e) => { if (!(/** @type {Element} */ (e.target)?.closest?.('.tour-card'))) follow = 0; };   // the key that brought this step here is none
    const find = () => {
      const el = visible(s.target);
      if (el) { place(el); setFound(step); setMissing(false); timer = window.setInterval(again, 150); return; }
      if (tries % 10 === 2) reveal();   // the view may have mounted only now (a lazy view on a slow PC takes a while)
      if (++tries < 60) timer = window.setTimeout(find, 50);   // up to 3 s: a view may load its data first (slow PCs, CI)
      else { setRect(null); setMissing(true); }
    };
    find();
    const does = ['wheel', 'pointerdown', 'keydown'];
    window.addEventListener('resize', again); does.forEach(e => window.addEventListener(e, hands, { passive: true }));
    return () => { clearTimeout(timer); clearInterval(timer); window.removeEventListener('resize', again); does.forEach(e => window.removeEventListener(e, hands)); };
  }, [id, step]);   // eslint-disable-line react-hooks/exhaustive-deps

  // steps that teach by doing
  useEffect(() => {
    if (!s?.waitFor) return;
    const done = () => onStep(step + 1);
    window.addEventListener(`tour:${s.waitFor}`, done);
    return () => window.removeEventListener(`tour:${s.waitFor}`, done);
  }, [id, step]);   // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => { card.current?.focus(); }, [step]);
  useLayoutEffect(() => { const h = card.current?.offsetHeight; if (h) setCardH(h); }, [id, step, missing]);   // what the card says decides its height

  if (!ch || !s) return null;
  const onKey = (/** @type {React.KeyboardEvent} */ e) => {
    if (e.key === 'Escape') { e.preventDefault(); onEnd(false); }
    else if (e.key === 'ArrowRight' || (e.key === 'Enter' && !s.waitFor)) { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
  };

  // the card goes beside the target where there is room, else below it, else in the middle; never past the window's bottom
  const W = 360, pad = 14, vw = window.innerWidth, vh = window.innerHeight, maxTop = Math.max(12, vh - cardH - 12);
  let pos = { left: vw / 2 - W / 2, top: Math.min(vh / 2 - 100, maxTop) };
  if (rect) {
    if (rect.right + pad + W < vw) pos = { left: rect.right + pad, top: Math.min(Math.max(rect.top, 12), maxTop) };
    else if (rect.left - pad - W > 0) pos = { left: rect.left - pad - W, top: Math.min(Math.max(rect.top, 12), maxTop) };
    else pos = { left: Math.min(Math.max(rect.left, 12), vw - W - 12), top: Math.min(rect.bottom + pad, maxTop) };
  }

  return (
    <div className="tour" data-testid="tour">
      {rect ? <div className="tour-hole" data-step={found + 1} data-target={s.target} style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }} />
        : <div className="tour-dim" />}
      <div className="tour-card" ref={card} tabIndex={-1} role="dialog" aria-modal="false" aria-labelledby="tour-title" onKeyDown={onKey}
        style={{ left: pos.left, top: pos.top, width: W }}>
        <div className="tour-count muted" aria-live="polite">{ch.title} · {step + 1} of {ch.steps.length}</div>
        <h3 id="tour-title">{s.title}</h3>
        <p>{missing ? 'This part of the screen is not open right now.' : s.body}</p>
        <div className="row">
          <button className="link" onClick={() => onEnd(false)}>Skip tour</button>
          <span className="grow" />
          {step > 0 && <button onClick={back}>Back</button>}
          {(!s.waitFor || missing) && <button className="primary" onClick={next}>{last ? 'Finish' : 'Next'}</button>}
          {s.waitFor && !missing && <span className="muted small">Try it, or <button className="link" onClick={next}>skip</button></span>}
        </div>
      </div>
    </div>
  );
}
