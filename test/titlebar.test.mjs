import { test, expect } from 'vitest';
import { saveLabel, windowTitle } from '../src/titlebar.js';

test('the title bar says whether the chapter is saved (HANDOFF 8.4: never a modal)', () => {
  expect(saveLabel('saved')).toEqual({ text: 'Saved', kind: 'ok' });
  expect(saveLabel('saving')).toEqual({ text: 'Saving…', kind: 'busy' });
  expect(saveLabel('unsaved')).toEqual({ text: 'Unsaved changes', kind: 'busy' });
  expect(saveLabel('error')).toEqual({ text: 'Not saved: see the message', kind: 'bad' });
  expect(saveLabel(null)).toBeNull();
});

test('the taskbar shows the novel name', () => {
  expect(windowTitle(null)).toBe('Inkwright');
  expect(windowTitle({ title: 'Untitled novel' })).toBe('Untitled novel — Inkwright');
});
