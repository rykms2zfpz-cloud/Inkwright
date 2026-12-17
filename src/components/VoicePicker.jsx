import { useEffect, useState } from 'react';
import { call } from '../api.js';

// Story Bible › Voice: which preset voice (Voice Lab, ADR 060) writes this novel. Stored in .margin/inkwright/voice.json.
export default function VoicePicker({ onPlan }) {
  const [v, setV] = useState(null);
  const [err, setErr] = useState('');
  const load = () => call('novelVoice.get').then(setV).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  if (!v) return err ? <p className="error small">{err}</p> : null;
  const save = patch => call('novelVoice.set', { preset: v.choice.preset, strength: v.choice.strength, ...patch })
    .then(r => { load(); if (r.filled) onPlan?.(); }).catch(e => setErr(e.message));
  const st = v.status;
  return (
    <section className="voice-picker" aria-label="Preset voice">
      <h3>Preset voice <small className="muted">learned in the Voice Lab (Style &amp; voice)</small></h3>
      {v.presets.length === 0 && !v.choice.preset
        ? <p className="muted small">No preset voices yet. Learn one from books you own in Style &amp; voice › Learn a voice from books.</p>
        : <>
          <label className="row">Writes this novel
            <select value={v.choice.preset || ''} onChange={e => save({ preset: e.target.value || null })}>
              <option value="">The plain writer (no preset voice)</option>
              {v.presets.map(p => <option key={p.id} value={p.id}>{p.name}{!p.matches ? ' (needs retraining)' : !p.ready ? ' (file missing)' : ''}</option>)}
            </select>
          </label>
          {v.choice.preset && <label className="row">Strength
            <input type="range" min="0.3" max="1" step="0.1" value={v.choice.strength} aria-label="Voice strength" onChange={e => save({ strength: Number(e.target.value) })} />
            <span className="muted small">{Math.round(v.choice.strength * 100)} %</span>
          </label>}
          {st.active && <p className="small" role="status">The writer drafts with “{st.name}”. A scene whose card says “preset voice: no” is written without it.</p>}
          {st.notice && <p className="warn small" role="status">{st.notice}</p>}
          {v.choice.preset && <p className="muted small">A voice learned from someone else’s books is for private drafting. Chapters written with it are checked for copied passages.</p>}
        </>}
      {err && <p className="error small">{err}</p>}
    </section>
  );
}
