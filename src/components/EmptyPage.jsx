/**
 * What a page shows while there is nothing in it: one sentence on what the page is for, one button to start, and a link to an example.
 * @param {{ children: import('react').ReactNode, start?: string, onStart?: () => void, disabled?: boolean, onExample?: () => void }} props
 */
export default function EmptyPage({ children, start, onStart, disabled = false, onExample }) {
  return (
    <div className="empty-page">
      <p>{children}</p>
      {(start || onExample) && <div className="row wrap">
        {start && <button className="primary" disabled={disabled} onClick={onStart}>{start}</button>}
        {onExample && <button className="link" onClick={onExample}>See an example</button>}
      </div>}
    </div>
  );
}
