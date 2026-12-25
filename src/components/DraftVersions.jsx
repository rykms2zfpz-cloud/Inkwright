// All versions of one part of a draft in a list (ADR 132): what each says where it goes its own way, which one is shown, and "keep only this one".
import { fmt } from '../api.js';
import { apart } from '../draftWords.js';

/** @param {{ part: any, onPick: (i: number) => void, onKeep: () => void }} props */
export default function DraftVersions({ part, onPick, onKeep }) {
  const ok = part.decision === 'accepted';
  return (
    <div className="draft-list" role="group" aria-label="All versions of this part">
      <ol>{part.versions.map((/** @type {any} */ v, /** @type {number} */ i) => {
        const now = i === part.pick, from = now ? 0 : apart(v.text, part.text), said = v.text.slice(from).trim();
        return <li key={i} className={now ? 'on' : ''}>
          <span className="grow"><span className="muted small">{fmt(v.words)} words{v.model ? ` · ${v.model}` : ''}{from > 0 ? ' · the same start, then:' : ''}</span>
            <span className="draft-said">{from > 0 && '… '}{said ? said.slice(0, 160) : 'It ends here.'}{said.length > 160 && '…'}</span></span>
          {now ? <span className="tag">Shown</span> : <button className="small" onClick={() => onPick(i)}>Show version {i + 1}</button>}</li>;
      })}</ol>
      <button className="small" disabled={!ok} title={ok ? 'The others are set aside; you can bring them back' : 'Accept the version you want first'} onClick={onKeep}>Keep only the accepted one</button>
    </div>
  );
}
