// What the job dock shows for a finished job (HANDOFF 8.1), and which novel a job is about.

export const KIND = {
  draft: 'Drafting with the local writer', 'draft-again': 'Writing another version', 'draft-words': 'Asking for other words', 'character-talk': 'Talking to a character', rehearsal: 'Rehearsing a scene', meaning: 'Reading for search by meaning', write: 'Writing a chapter', loop: 'Auto-write', plan: 'Planning', brainstorm: 'Brainstorming',
  bakeoff: 'Voice bake-off', compare: 'Blind comparison', reconcile: 'Checking your rules', map: 'Mapping chapters', revise: 'Revising', agent: 'Claude agent', download: 'Download',
  image: 'Painting a picture', title3d: 'Making the 3D title', comfy: 'Starting ComfyUI', summary: 'Chapter summary', sections: 'Checking your genre sections', overnight: 'Overnight run', clip: 'Making a clip',
  imagebake: 'Image bake-off', setup: 'Installing a program', refs: 'Adding reference books', 'refs-notes': 'Studying scenes', 'refs-ratings': 'Looking up ratings', outline: 'Story outline', cast: 'Reading a description', skills: 'Choosing skills', 'outline-chat': 'Talking the outline through',
};

/** True when a finished job made a chapter the author can open (not a picture, a summary, or a revision that waits). @param {any} job */
export function chapterResult(job) {
  return !!job && job.status !== 'running' && job.kind !== 'revise' && typeof job.result?.file === 'string' && /\.md$/i.test(job.result.file);
}

/** The job with the novel it works on: a novel can't be left while its job runs, so it is the one open when the job is first seen. @param {any} was the job shown so far @param {any} job @param {string | undefined} root the open novel */
export const withNovel = (was, job, root) => ({ ...job, root: (was?.id === job.id && was.root) || root });

/** Is this job's result about the open novel? After a reload of the window it is not known; then it counts. @param {any} job @param {string | undefined} root */
export const ofNovel = (job, root) => !job?.root || job.root === root;
