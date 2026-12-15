import { call } from './api.js';

/**
 * Asks, then forgets what Inkwright still keeps from chapters that are no longer in the book (ADR 046).
 * @param {any} ctx @param {() => void} [done]
 */
export async function forgetGone(ctx, done) {
  try {
    const p = await call('forget.plan');
    if (!p.log && !p.roadmap && !p.untied) return ctx.notify('Nothing is left over from deleted chapters.', 'ok');
    const list = p.chapters.map(c => `${c.number}. ${c.title}`).join(', ');
    const what = [`${p.log} chapter log entr${p.log === 1 ? 'y' : 'ies'}`, p.roadmap && `${p.roadmap} roadmap entr${p.roadmap === 1 ? 'y' : 'ies'} made from them`, p.ledger && `${p.ledger} ledger line${p.ledger === 1 ? '' : 's'}`, p.continuity && `${p.continuity} continuity change${p.continuity === 1 ? '' : 's'}`, p.summaries && `${p.summaries} story summar${p.summaries === 1 ? 'y' : 'ies'}`].filter(Boolean).join(', ');
    if (!window.confirm(`Forget the chapters that are no longer in the book?\n\nChapters: ${list || '(none in the log)'}\n\nThis removes ${what}.${p.untied ? ` ${p.untied} roadmap entr${p.untied === 1 ? 'y' : 'ies'} you or the planning made stay, no longer tied to a chapter.` : ''}${p.keep === 0 ? ' The progression ledger starts again from the plan.' : ''} The plan cards those chapters used up come back.\n\nOnly do this if the chapters are gone for good. The old files are kept in the novel's backups.`)) return;
    await call('forget.apply');
    ctx.notify('The deleted chapters are forgotten.', 'ok');
    done?.();
  } catch (e) { ctx.notify(e.message, 'error'); }
}
