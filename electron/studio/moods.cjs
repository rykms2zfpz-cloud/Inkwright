'use strict';
// What a character does in Studio (M15 item 16, ADR 108): breathing, walking or a mood. Studio plays MetaHuman's own
// loops (moods.py knows them by the same ids). Fails closed: only a character whose sheet says 18 or older is posed.

const MOODS = ['breathing', 'walking', 'happy', 'angry', 'sad', 'afraid', 'surprised'];

/** @param {any} show @returns {{ mood?: string }} */
const askedMood = show => (MOODS.includes(show?.mood) ? { mood: show.mood } : {});

/**
 * The mood to play, or a sentence why the character stands still.
 * @param {any} sheet @param {any} show @returns {{ mood: string | null, note: string | null }}
 */
function moodFor(sheet, show) {
  const { mood } = askedMood(show);
  if (!mood) return { mood: null, note: null };
  const age = sheet?.age;
  if (typeof age !== 'number' || !Number.isFinite(age)) return { mood: null, note: 'This character stands still in Studio, because the sheet has no age. Only adults (18 or older) are posed.' };
  if (age < 18) return { mood: null, note: 'This character stands still in Studio. Only adults (18 or older) are posed.' };
  return { mood, note: null };
}

module.exports = { MOODS, askedMood, moodFor };
