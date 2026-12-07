// Two job lanes (ADR 032): the main job and a download or install next to it.

/**
 * The job the dock shows: the one picked in the status bar, else the running main job, else a running download,
 * else the one that changed last.
 */
export function dockJob(job, bgJob, pick) {
  const both = [job, bgJob].filter(Boolean);
  return both.find(j => j.id === pick) || both.find(j => j.status === 'running') || both.sort((a, b) => (b.started || 0) - (a.started || 0))[0] || null;
}
