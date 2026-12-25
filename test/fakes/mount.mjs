// Runs one component in Node, without a browser: stand-ins for React's hooks that draw again after every change, as React
// does. Children stay undrawn. The test file has to replace the hooks itself (vi.mock is per file):
//   vi.mock('react', async real => ({ ...(await real()), ...(await import('./fakes/mount.mjs')).hooks }));
/** @type {any} */
let at = null;   // the component that is being drawn
const slot = (/** @type {() => any} */ make) => { const me = at, k = me.i++; if (!(k in me.slots)) me.slots[k] = make(); return me.slots[k]; };
const changed = (/** @type {any[] | undefined} */ a, /** @type {any[] | undefined} */ b) => !a || !b || a.some((x, i) => !Object.is(x, b[i]));
const effect = (/** @type {() => any} */ run, /** @type {any[] | undefined} */ deps) => { const me = at, e = slot(() => ({})); if (changed(e.deps, deps)) me.effects.push({ e, run }); e.deps = deps; };
const memo = (/** @type {() => any} */ make, /** @type {any[]} */ deps) => { const m = slot(() => ({})); if (changed(m.deps, deps)) { m.deps = deps; m.value = make(); } return m.value; };

export const hooks = {
  useState: (/** @type {any} */ v) => {
    const me = at, s = slot(() => ({ v: typeof v === 'function' ? v() : v }));
    s.set ??= (/** @type {any} */ x) => { const next = typeof x === 'function' ? x(s.v) : x; if (Object.is(next, s.v)) return; s.v = next; me.dirty = true; me.draw(); };
    return [s.v, s.set];
  },
  useRef: (/** @type {any} */ v) => slot(() => ({ current: v })),
  useEffect: effect, useLayoutEffect: effect,
  useContext: (/** @type {any} */ c) => c._currentValue,   // the default: nothing here stands in a provider
  useMemo: memo, useCallback: (/** @type {any} */ f, /** @type {any[]} */ deps) => memo(() => f, deps),
  useEffectEvent: (/** @type {any} */ f) => { const r = slot(() => ({ call: (/** @type {any[]} */ ...a) => r.f(...a) })); r.f = f; return r.call; },
};

/** @param {(props: any) => any} component @param {any} props */
export function mount(component, props) {
  const me = { i: 0, slots: /** @type {any[]} */ ([]), effects: /** @type {any[]} */ ([]), dirty: true, busy: false, gone: false, tree: /** @type {any} */ (null),
    draw() {
      if (me.busy || me.gone) return;
      me.busy = true;
      for (let n = 0; me.dirty; n++) {
        if (n > 50) throw new Error('It draws again and again.');
        me.dirty = false; me.i = 0; at = me;
        me.tree = component(props); at = null;
        if (me.dirty) continue;   // changed while drawing: once more before the effects, as in React
        const list = me.effects; me.effects = [];
        for (const { e } of list) e.end?.();
        for (const { e, run } of list) e.end = run();
      }
      me.busy = false;
    } };
  me.draw();
  /** @param {any} t @param {(p: any, type: any) => any} f @returns {any} the props of the first element that fits */
  const find = (t, f) => { for (const x of [t].flat(9)) { if (!x || typeof x !== 'object' || !x.props) continue; if (f(x.props, x.type)) return x.props; const r = find(x.props.children, f); if (r) return r; } return null; };
  const words = (/** @type {any} */ t) => [t].flat(9).map((/** @type {any} */ x) => (typeof x === 'string' || typeof x === 'number' ? x : x?.props ? words(x.props.children) : '')).join('');
  return {
    find: (/** @type {(p: any, type: any) => any} */ f) => find(me.tree, f),
    text: () => words(me.tree),
    set: (/** @type {any} */ p) => { props = { ...props, ...p }; me.dirty = true; me.draw(); },
    close: () => { me.gone = true; for (const s of me.slots) s?.end?.(); },
  };
}
