import Icon from './Icon.jsx';
import { TODAY, fold, menuOf, pin } from '../menu.js';

/** @param {{ page: import('../menu.js').Page, on: boolean, pinned: boolean, onOpen: () => void, onPin: () => void }} props */
function Item({ page, on, pinned, onOpen, onPin }) {
  const say = pinned ? `Take ${page.label} out of the favourites` : `Keep ${page.label} at the top`;
  return (
    <div className="nav-item">
      <button className={on ? 'on' : ''} title={page.label} aria-current={on ? 'page' : undefined} onClick={onOpen}><Icon name={/** @type {any} */ (page.id)} /><span className="lbl">{page.label}</span></button>
      <button className={`pin${pinned ? ' pinned' : ''}`} title={say} aria-label={say} aria-pressed={pinned} onClick={onPin}><Icon name="pin" filled={pinned} size={13} /></button>
    </div>
  );
}

/** The pages of the open novel: the author's favourites, then the groups, which fold. @param {{ settings: any, save: (patch: any) => void, view: string, setView: (v: string) => void }} props */
export default function Menu({ settings, save, view, setView }) {
  const { pinned, groups } = menuOf(settings, view);
  const item = (/** @type {import('../menu.js').Page} */ p, fav = false) => <Item key={p.id} page={p} on={view === p.id} pinned={fav} onOpen={() => setView(p.id)} onPin={() => save(pin(settings, p.id, !fav))} />;
  return <>
    <button className={`nav-today${view === TODAY.id ? ' on' : ''}`} title={TODAY.label} aria-current={view === TODAY.id ? 'page' : undefined} onClick={() => setView(TODAY.id)}><Icon name="today" /><span className="lbl">{TODAY.label}</span></button>
    {pinned.length > 0 && <div className="nav-group favourites" role="group" aria-label="Favourites"><div className="nav-group-title">Favourites</div>{pinned.map(p => item(p, true))}</div>}
    {groups.map(g => (
      <div key={g.id} className="nav-group" role="group" aria-label={g.title}>
        <details open={!g.folded} onToggle={e => { const shut = !e.currentTarget.open; if (shut !== g.folded) save(fold(settings, g.id, shut)); }}>
          <summary className="nav-group-title">{g.title}</summary>
          {g.pages.filter(p => p !== g.here).map(p => item(p))}
        </details>
        {g.here && item(g.here)}
      </div>))}
  </>;
}
