import { CLAUDE_ONLY } from './edition.js';

// Help pages (HANDOFF Part 16.3): Markdown in resources/help/, served by the main process ('help.page').

const ALL = [
  { id: 'index', title: 'Help: Start here' },
  { id: 'library', title: 'Help: Library' },
  { id: 'references', title: 'Help: Reference books' },
  { id: 'today', title: 'Help: Today' },
  { id: 'plan', title: 'Help: Plan' },
  { id: 'outline', title: 'Help: Story outline' },
  { id: 'cast', title: 'Help: Cast' },
  { id: 'powers', title: 'Help: Power system' },
  { id: 'world', title: 'Help: Universe' },
  { id: 'write', title: 'Help: Write' },
  { id: 'roadmap', title: 'Help: Roadmap' },
  { id: 'graph', title: 'Help: Story graph' },
  { id: 'style', title: 'Help: Style & voice' },
  { id: 'notes', title: 'Help: Notes desk' },
  { id: 'revise', title: 'Help: Revise' },
  { id: 'images', title: 'Help: Images' },
  { id: 'publish', title: 'Help: Publish' },
  { id: 'book', title: 'Help: Book' },
  { id: 'settings', title: 'Help: Settings' },
  { id: 'keyboard', title: 'Help: Keyboard shortcuts' },
  { id: 'ai-setup', title: 'Help: Setting up the AI' },
  { id: 'privacy', title: 'Help: Privacy and explicit chapters' },
  { id: 'whats-new', title: 'What’s new' },
];
const MAC_PAGE = { id: 'mac', title: 'Help: Inkwright on your Mac' };
const LOCAL_ONLY = ['references', 'images', 'ai-setup'];   // pages about what the Claude edition leaves out (ADR 173)
/** @param {boolean} claudeOnly */
export const helpPages = claudeOnly => (claudeOnly ? [...ALL.slice(0, 1), MAC_PAGE, ...ALL.slice(1).filter(p => !LOCAL_ONLY.includes(p.id))] : ALL);
export const HELP_PAGES = helpPages(CLAUDE_ONLY);

/** The page F1 opens in each view. */
export const VIEW_HELP = { home: 'library', refs: CLAUDE_ONLY ? 'mac' : 'references', today: 'today', plan: 'plan', outline: 'outline', cast: 'cast', powers: 'powers', world: 'world', write: 'write', roadmap: 'roadmap', graph: 'graph', style: 'style', notes: 'notes', revise: 'revise', images: 'images', publish: 'publish', book: 'book', settings: 'settings', help: 'index' };

/** The newest version heading (`## 0.3.0`) on the What's new page. @param {string} md */
export function latestVersion(md) {
  return md.match(/^##\s+v?(\d+\.\d+\.\d+)/m)?.[1] ?? null;
}

/**
 * Whether the status bar shows "What's new": after an update only, never on a fresh profile (the wizard covers that).
 * @param {{ onboarded?: boolean, seenVersion?: string | null }} s @param {string} version
 */
export function whatsNewNote(s, version) {
  return !!s.onboarded && s.seenVersion !== version;
}
