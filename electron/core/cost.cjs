// Does power cost something here? (F5, ADR 174) The author's one answer, and what follows from it in every prompt and check.
// An open answer is no answer: nothing asks for a price, nothing warns about a missing one. A cost is what somebody pays,
// a limit is what power cannot do, effort is training and time; only the first one hangs on this answer.

/** @typedef {{ cost: boolean, wins: boolean, costs?: boolean }} Marks  cost: using power takes something; wins: winning does; costs: the author wrote what it takes */

const ANSWERS = ['no', 'effort', 'sometimes', 'always'];
/** The answer as the plan and the planner read it. */
const SAYS = /** @type {Record<string, string>} */ ({
  no: 'Power is simply good here: using it and winning take nothing away from anybody.',
  effort: 'Getting stronger takes effort and time: training, practice, patience. Using power takes nothing away.',
  sometimes: 'Small uses of power are free; the big ones cost something, and the reader sees what.',
  always: 'Every use of power costs something, and the reader sees what.',
});
const pays = (/** @type {any} */ answer) => answer === 'sometimes' || answer === 'always';

/** What the texts may say about a price, for a setup or for the plan it became. @param {any} x @returns {Marks} */
function marks(x) {
  const hard = !!x?.hardWins || (Array.isArray(x?.cards) && x.cards.some((/** @type {any} */ p) => p?.deck === 'feel' && p.items?.some((/** @type {any} */ c) => !c.auto && /every win costs/i.test(`${c.title} ${c.text || ''}`))));
  return { cost: pays(x?.powerCost), wins: x?.powerCost === 'always' || (hard && x?.powerCost !== 'no'), costs: !!x?.ladder?.costs };
}

/** Texts carry their sentences about a price as `[[cost: … ]]`, with `|| …` for the other case. @param {string} text @param {Marks} on */
const say = (text, on) => text.replace(/\[\[(cost|wins|costs):((?:(?!\]\]).)*?)(?:\|\|((?:(?!\]\]).)*))?\]\]/gs, (_m, k, yes, no = '') => (on[/** @type {'cost'} */ (k)] ? yes : no));

module.exports = { ANSWERS, SAYS, pays, marks, say };
