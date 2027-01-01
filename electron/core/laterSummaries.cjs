// The private summary of a chapter that was just accepted needs the main lane (one local model at a time). When another
// task holds it, the chapter waits here and gets its summary after that task; accepting a draft never fails because of it.
// Until then the chapter log keeps the summary from the scene cards. The list lives in memory only.
const PAUSE = 3000;   // a task often starts the next one itself: that one goes first

/**
 * @param {{ jobs: { current: any }, open: () => any, start: (novel: any, rel: string) => { id: string }, pause?: number }} o
 *   `open`: the novel that is open now, or null
 */
function laterSummaries({ jobs, open, start, pause = PAUSE }) {
  /** @type {{ root: string, rel: string }[]} */
  let waiting = [];
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  const busy = () => jobs.current?.status === 'running';

  function next() {
    const novel = open();
    if (busy() || !novel) return;
    const i = waiting.findIndex(w => w.root === novel.root);
    if (i < 0) return;
    const [w] = waiting.splice(i, 1);
    if (!w) return;
    if (novel.exists(w.rel)) start(novel, w.rel); else next();   // renamed or deleted since: it keeps the summary it has
  }

  return {
    /** Starts the summary now, or keeps the chapter for later. @param {any} novel @param {string} rel @returns {string | null} the job's id */
    add(novel, rel) {
      if (!busy()) return start(novel, rel).id;
      waiting = [...waiting.filter(w => w.root !== novel.root || w.rel !== rel), { root: novel.root, rel }];
      return null;
    },
    /** Call when a main task has ended. */
    ended() {
      clearTimeout(timer);
      if (!waiting.length) return;
      timer = setTimeout(next, pause);
      timer.unref?.();
    },
    count: () => waiting.length,
  };
}

module.exports = { laterSummaries };
