import { useState } from 'react';
import { call } from '../api.js';

/**
 * How names are spoken when a chapter is read aloud (ADR 148): the author writes a name the way it sounds, listens, and keeps it.
 * @param {{ names: { list: { word: string, as: string }[], names: string[] }, picked: string, notify: (m: string, k?: string) => void,
 *   onChange: (list: any[]) => void, listen: (text: string) => void }} props `picked`: what is marked in the text
 */
export default function SpokenNames({ names, picked, notify, onChange, listen }) {
  const known = (/** @type {string} */ w) => names.list.find(x => x.word === w)?.as || '';
  const [word, setWord] = useState(picked), [as, setAs] = useState(known(picked));
  const set = (/** @type {string} */ w, /** @type {string} */ to) => call('spoken.set', w, to).then(onChange).catch((/** @type {any} */ e) => { notify(e.message, 'error'); throw e; });
  const save = (/** @type {any} */ e) => { e.preventDefault(); set(word, as).then(() => { setWord(''); setAs(''); }, () => {}); };
  const pick = (/** @type {string} */ w) => { setWord(w); if (known(w)) setAs(known(w)); };
  const ready = word.trim() && as.trim();
  return (
    <form className="spoken-names small" aria-label="Say names right" onSubmit={save}>
      <p className="muted">Write a name the way it should sound, for example Xae’lith: Zay-lith. Only the voice uses it. Your text stays as it is.</p>
      <div className="row wrap">
        <label className="row">Name<input value={word} list="spoken-known" maxLength={80} onChange={e => pick(e.target.value)} /></label>
        <datalist id="spoken-known">{names.names.map(n => <option key={n} value={n} />)}</datalist>
        <label className="row">Sounds like<input value={as} maxLength={80} onChange={e => setAs(e.target.value)} /></label>
        <button type="button" className="small" disabled={!as.trim()} onClick={() => listen(as)}>Listen</button>
        <button className="primary small" disabled={!ready}>Save</button>
      </div>
      {names.list.length > 0 && <ul>{names.list.map(x => <li key={x.word} className="row">
        <button type="button" className="small" title="Change it" onClick={() => { setWord(x.word); setAs(x.as); }}>{x.word}: {x.as}</button>
        <button type="button" className="icon" title={`Say ${x.word} as it is written`} aria-label={`Say ${x.word} as it is written`} onClick={() => set(x.word, '').catch(() => {})}>×</button></li>)}</ul>}
    </form>
  );
}
