// Inkwright's own small icons: one line width, one size, and the colour of the text next to them. Signs from the Windows fonts
// were used before; they look different on every PC, and some of them come out as coloured emoji.
const PATHS = {
  library: 'M2.5 13.5v-11h3v11zM5.5 13.5v-9h3v9zM8.8 5l2.9-.8 2.3 8.6-2.9.8z',
  refs: 'M8 4.2C6.6 3 4.5 2.7 2 2.8v9.7c2.5-.1 4.6.2 6 1.4 1.4-1.2 3.5-1.5 6-1.4V2.8c-2.5-.1-4.6.2-6 1.4zM8 4.2v9.7',
  plan: 'M8 1.8a4.2 4.2 0 0 0-2.3 7.7c.5.4.8.9.8 1.5h3c0-.6.3-1.1.8-1.5A4.2 4.2 0 0 0 8 1.8zM6.5 13h3M7.2 14.6h1.6',
  outline: 'M2.5 3.5h2M7 3.5h6.5M4.5 8h2M9 8h4.5M4.5 12.5h2M9 12.5h4.5',
  cast: 'M8 8a2.7 2.7 0 1 0 0-5.4A2.7 2.7 0 0 0 8 8zM2.8 13.8c.4-2.6 2.5-4 5.2-4s4.8 1.4 5.2 4',
  powers: 'M9 1.8 3.5 9H7.6L7 14.2 12.5 7H8.4z',
  world: 'M8 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM2 8h12M8 2c2 1.8 2.9 3.8 2.9 6S10 12.2 8 14c-2-1.8-2.9-3.8-2.9-6S6 3.8 8 2z',
  roadmap: 'M4 13.8a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2zM12 5.4a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2zM5.6 12.2H10a2.1 2.1 0 0 0 0-4.2H6a2.1 2.1 0 0 1 0-4.2h4.4',
  graph: 'M4 6a1.7 1.7 0 1 0 0-3.4A1.7 1.7 0 0 0 4 6zM12.3 7.6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM7 14a1.8 1.8 0 1 0 0-3.6A1.8 1.8 0 0 0 7 14zM5.7 4.7l5.1 1.1M4.7 5.9l1.7 4.6M11.4 7.3l-3.1 3.6',
  today: 'M8 5.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1',
  write: 'M13.5 2.5C9 2.6 5.2 5 4.2 10.5L2.5 13.8M4.2 10.5c4.6.4 8-2 9.3-8M4.6 9.2l4-3.4',
  style: 'M2 8h1.2M4.9 5.5v5M7.5 3v10M10.1 5v6M12.7 6.7v2.6M14 8h.2',
  notes: 'M2.5 3h11v8H7.8L4.8 13.7V11H2.5zM5 5.8h6M5 8.2h4',
  revise: 'M13.5 7.5v6h-11v-11h7.5M5.5 7.5 8 10l5.7-7',
  images: 'M2 3h12v10H2zM5.3 7a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2zM2.3 12l3.5-3.3 2.2 2 2.8-3.2 3 3.5',
  book: 'M3.5 13V3.7c0-.9.7-1.5 1.5-1.5h7.5v9.6H5A1.4 1.4 0 0 0 3.5 13zM3.5 13c0 .6.6 1 1.5 1h7.5v-2.2M6 5h4',
  publish: 'M8 10.2V2.5M4.9 5.4 8 2.3l3.1 3.1M2.5 9.5v4h11v-4',
  help: 'M8 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM6.2 6.3c.1-1.1.8-1.8 1.9-1.8s1.9.7 1.9 1.7c0 1.5-2 1.5-2 3M8 11.3v.2',
  sun: 'M8 10.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6zM8 1.5v1.3M8 13.2v1.3M1.5 8h1.3M13.2 8h1.3M3.4 3.4l.9.9M11.7 11.7l.9.9M3.4 12.6l.9-.9M11.7 4.3l.9-.9',
  moon: 'M13.5 9.6A5.7 5.7 0 0 1 6.4 2.5a5.7 5.7 0 1 0 7.1 7.1z',
  settings: 'M2 4.5h6M11.5 4.5H14M9.7 6.2a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4zM2 11.5h2.5M8 11.5h6M6.3 13.2a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4z',
  check: 'M3 8.6l3.3 3.2L13 4.6',
  close: 'M4 4l8 8M12 4l-8 8',
  update: 'M13 8a5 5 0 1 1-1.6-3.7M13.2 2v2.8h-2.8',
  pin: 'M8 2l1.7 3.7 4 .5-3 2.7.8 4L8 11l-3.5 1.9.8-4-3-2.7 4-.5z',
  lock: 'M3.5 7h9v6.5h-9zM5.4 7V5.2a2.6 2.6 0 0 1 5.2 0V7',
  unlock: 'M3.5 7h9v6.5h-9zM5.4 7V5.2a2.6 2.6 0 0 1 5-1',
  trash: 'M3 4.3h10M6.3 4.3V2.7h3.4v1.6M4.3 4.3l.6 9.2h6.2l.6-9.2M6.8 6.8v4.2M9.2 6.8v4.2',
  edit: 'M3 13l.6-2.9 7-7a1.3 1.3 0 0 1 1.9 0l.4.4a1.3 1.3 0 0 1 0 1.9l-7 7zM9.7 4l2.3 2.3',
  talk: 'M2.5 3h11v7.5H8l-3.2 2.8v-2.8H2.5z',
  listen: 'M2.5 6.2v3.6h2.3L8 12.5v-9L4.8 6.2zM10.3 6c1 1.2 1 2.8 0 4M12.3 4.3c2 2.2 2 5.2 0 7.4',
};

/** @typedef {keyof typeof PATHS} IconName */
export const ICONS = /** @type {IconName[]} */ (Object.keys(PATHS));

/** An icon beside words, or in a button that has a label of its own; screen readers skip it. @param {{ name: IconName, filled?: boolean, size?: number }} props */
export default function Icon({ name, filled = false, size = 16 }) {
  return (
    <svg className="ico" width={size} height={size} viewBox="0 0 16 16" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
