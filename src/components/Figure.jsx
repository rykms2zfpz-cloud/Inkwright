import { useEffect, useRef, useState } from 'react';
import { call } from '../api.js';
import { useEye } from '../useEye.js';
import { build, load } from '../figure/figure.js';
import { createDrawer } from '../figure/draw.js';
import bodyUrl from '../figure/body.bin?url';

/** @type {Promise<any> | null} */ let data = null;
/** The body file, read once. After a failure the next try reads it again. */
const body = () => (data ??= load(bodyUrl).catch(e => { data = null; throw e; }));
const CLOTH = '#6b7078';

/**
 * The character as a figure beside the sheet, without Unreal (M15 item 17, ADR 110). It draws only when the sheet or the view
 * changes, so it costs nothing while it stands there.
 * @param {{ sheet: any }} props
 */
export default function Figure({ sheet }) {
  const [plan, setPlan] = useState(/** @type {any} */ (null)), [ready, setReady] = useState(/** @type {any} */ (null)), [problem, setProblem] = useState(''), [face, setFace] = useState(false);
  const { age, sex, ancestry, body: shape, look, parts } = sheet;
  useEffect(() => {
    const t = setTimeout(() => call('cast.figure', { age, sex, ancestry, body: shape, look, parts }).then(p => { setPlan(p); setProblem(''); }).catch(e => setProblem(e.message)), 80);
    return () => clearTimeout(t);
  }, [age, sex, ancestry, shape, look, parts]);
  const drawn = !!plan?.ok;
  useEffect(() => { let on = true; if (drawn) body().then(d => { if (on) setReady(d); }).catch(e => { if (on) setProblem(e.message); }); return () => { on = false; }; }, [drawn]);
  if (problem) return <aside className="figure"><p className="muted small">The figure can't be shown: {problem}</p></aside>;
  if (!plan) return <aside className="figure" />;
  if (!plan.ok) return <aside className="figure" aria-label="Figure"><p className="muted small">{plan.why}</p></aside>;
  return (
    <aside className="figure" aria-label="Figure">
      {ready ? <View key={String(face)} data={ready} plan={plan} face={face} name={sheet.name} onProblem={setProblem} /> : <p className="muted small">Loading the figure…</p>}
      <div className="row"><button className="small" onClick={() => setFace(!face)}>{face ? 'Whole body' : 'Face'}</button><span className="muted small">{Math.round(plan.heightCm)} cm · drag to turn</span></div>
      {plan.note && <p className="muted small">{plan.note}</p>}
    </aside>
  );
}

/** @param {{ data: any, plan: any, face: boolean, name: string, onProblem: (m: string) => void }} props */
function View({ data: d, plan, face, name, onProblem }) {
  const canvas = useRef(/** @type {HTMLCanvasElement | null} */ (null)), drawer = useRef(/** @type {ReturnType<typeof createDrawer>} */ (null));
  const { eye, props } = useEye({ yaw: 0.45, pitch: 0.04, zoom: face ? 5 : 0.88 }, { min: 0.6, max: 9, low: -0.6, high: 1.2 });
  const [life, setLife] = useState(0);   // the graphics driver can take the drawing away and give it back
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const lost = (/** @type {Event} */ e) => e.preventDefault(), back = () => setLife(n => n + 1);
    c.addEventListener('webglcontextlost', lost); c.addEventListener('webglcontextrestored', back);
    try { drawer.current = createDrawer(c); } catch (e) { onProblem(/** @type {Error} */ (e).message); return; }
    if (!drawer.current) onProblem('this PC offers no 3D drawing (WebGL).');
    return () => { c.removeEventListener('webglcontextlost', lost); c.removeEventListener('webglcontextrestored', back); drawer.current?.free(); drawer.current = null; };
  }, [life, onProblem]);
  useEffect(() => { drawer.current?.set(build(d, plan)); }, [d, plan, life]);
  useEffect(() => {
    const id = requestAnimationFrame(() => drawer.current?.draw(eye, plan.heightCm, { ...plan.colours, cloth: CLOTH }, face ? 0.925 : 0.5));
    return () => cancelAnimationFrame(id);
  }, [eye, plan, face, life]);
  return <canvas ref={canvas} width={560} height={900} tabIndex={0} role="img" aria-label={`${name} as a figure. Arrow keys turn it, plus and minus zoom.`} {...props} />;
}
