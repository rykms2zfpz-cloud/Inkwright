// What the custom title bar shows (HANDOFF Part 8.1 and 8.4): the novel's name and whether the chapter is saved.

/** @param {string | null | undefined} state 'saved' | 'saving' | 'unsaved' | 'error' from the Write view */
export function saveLabel(state) {
  if (state === 'saved') return { text: 'Saved', kind: 'ok' };
  if (state === 'saving') return { text: 'Saving…', kind: 'busy' };
  if (state === 'unsaved') return { text: 'Unsaved changes', kind: 'busy' };
  if (state === 'error') return { text: 'Not saved: see the message', kind: 'bad' };
  return null;
}

/** The window title, which Windows shows on the taskbar and in Alt+Tab. @param {{ title: string } | null} novel */
export function windowTitle(novel) {
  return novel ? `${novel.title} — Inkwright` : 'Inkwright';
}
