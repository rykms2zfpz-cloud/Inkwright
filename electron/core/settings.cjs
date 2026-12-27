// App-wide settings (per Windows user), kept in the app's data folder. Novel-specific settings live in the novel's .margin folder.
const fs = require('fs');
const path = require('path');
const os = require('os');
const edition = require('../edition.cjs');

const DEFAULTS = {
  backend: 'claude',              // 'claude' (your Claude sign-in) or 'ollama' (free, local)
  claudePath: '',                 // empty = find it automatically
  claudePlanModel: 'sonnet',      // planning session, checks, notes
  claudeWriteModel: 'opus',       // chapter writing (best prose); 'sonnet' costs far less of your plan
  claudeChatModel: 'sonnet',
  claudeEffort: '',               // '' = Claude's default, or low/medium/high
  ollamaHost: 'http://127.0.0.1:11434',
  ollamaModel: '',                // the writer model (prose)
  helperModel: '',                // checks and summaries; '' = the writer model does both (no swaps)
  voiceLabRoot: '',               // Voice Lab training tools folder (venv, llama.cpp, models); '' = not set up (ADR 060)
  studioProject: '',              // Inkwright Studio's Unreal project folder (ADR 050); '' = not set up
  studioEngine: '',               // Unreal Engine folder or UnrealEditor.exe; '' = found by itself (UE_5.x under Epic Games)
  writeWith: '',                  // 'claude' (Claude writes whole chapters) | 'local' (the local writer drafts) | '' = from the backend (ADR 037)
  director: 'auto',               // who plans the scene cards: 'auto' (follows the backend) | 'claude' | 'local'
  directorModel: '',              // the local director's Ollama model ('' = the writer model) or 'koboldcpp'
  claudeLimit: 'wait',            // an overnight run at Claude's usage limit: 'wait' for the reset | 'local' = the local director goes on (ADR 065)
  references: true,               // the local writer sees passages from the reference library (ADR 063)
  referenceTokens: 1500,          // the most tokens those passages may take per scene
  matureScenes: 'explicit',       // sexual scenes by the local writer: 'explicit' | 'fade' = fade to black (ADR 069)
  writerBackend: 'ollama',        // 'ollama' or 'koboldcpp' (optional: DRY, XTC and the slop-phrase ban)
  koboldHost: 'http://127.0.0.1:5001',
  koboldTemplate: 'mistral',      // the chat template of the GGUF KoboldCpp runs
  koboldExe: '',                  // KoboldCpp run by Inkwright (ADR 036): '' = Inkwright's own copy in the data folder
  koboldModel: '',                // the GGUF Inkwright starts KoboldCpp with; '' = a KoboldCpp the author starts by hand
  koboldContext: 16384,
  koboldSampler: 'auto',          // 'auto' = Adaptive-P when KoboldCpp has it (1.105.2+), 'classic' = DRY + XTC (ADR 044)
  koboldGpu: /** @type {'cuda' | 'vulkan' | 'cpu'} */ ('cuda'),   // 'cuda' (NVIDIA) | 'vulkan' (any card) | 'cpu'
  overnightNovel: '',             // the novel of an overnight run that was going: the next start resumes it (M10)
  crashSeen: '',                  // the newest crash report the author was told about (M11, ADR 025)
  nightTempLimit: 83,             // °C: the overnight run pauses above this (HANDOFF Part 4 item 15)
  comfyHost: 'http://127.0.0.1:8188', // ComfyUI on this PC only (HANDOFF Part 5.1)
  comfyPath: '',                  // the ComfyUI folder the author picked; '' = look in the usual places
  blenderPath: '',                // blender.exe for 3D titles (ADR 113); '' = the newest one in Program Files
  imageStyle: 'painterly',        // painterly | anime | realistic (Part 14: painterly fantasy)
  imageModels: {},                // { [style]: catalog id }: the image bake-off's winner goes first (ADR 027)
  monetize: true,                 // the book earns money (Patreon, KDP): hide non-commercial models (Part 14)
  brainstormBlind: false,         // hide which model wrote each brainstorm card (HANDOFF 2.2)
  numCtx: 16384,                  // Nemo-class models stay coherent to ~16K (RULER), HANDOFF Part 4 #3
  temperature: 0.85,
  minP: 0.05,
  repeatPenalty: 1.05,
  novelsFolder: path.join(os.homedir(), 'Documents', 'Novels'),
  recent: [],
  theme: 'system',
  ultrawide: 'auto',              // 'auto' | 'on' | 'off' (src/layout.js)
  uiScale: 1,                     // zoom factor for the whole interface
  editorFont: 'Georgia',
  editorSize: 20,
  lineWidth: 720,
  smartQuotes: true,
  startPage: 'today',             // the page a novel with chapters opens with: 'today' | 'write' (ADR 155)
  pointOut: false,                // no AI changes the text of a chapter that exists (ADR 163)
  typewriter: false,              // the line you write stays in the middle (ADR 089)
  dimOthers: false,               // focus mode: only the paragraph you write in is at full strength
  readVoice: '',                  // the voice that reads aloud; empty: the first English one of this PC (ADR 139)
  readSpeed: 1,
  voiceHost: 'http://127.0.0.1:5011',   // where Inkwright runs the Kokoro voice (ADR 147), this PC only
  autoUpdate: true,
  beside: '',                     // the page next to the open one in the ultrawide layout, '' for one page (ADR 162)
  menuFolded: [], menuPinned: [],   // the main menu: folded groups, and pages kept at the top (ADR 150)
  jumpList: true,                 // recent novels in the taskbar menu (ADR 090)
  jumpHidden: [],                 // the ones the author removed there
  onboarded: false,
  tour: {},                       // tour progress: { [chapterId]: 'done' | stepIndex } (HANDOFF 16.2)
  tourHint: true,                 // the Library offers the tour until it is taken or closed
  seenVersion: null,              // the version whose What's new the author has seen (HANDOFF 16.3)
  windowState: {},               // window position per monitor (core/windowState.cjs)
};

/** @typedef {typeof DEFAULTS & Record<string, any>} Settings */
/** @type {string | null} */
let file = null;
/** @type {Settings | null} */
let cache = null;

/** @param {string} userDataDir */
function init(userDataDir) {
  file = path.join(userDataDir, 'settings.json');
  cache = null;
}

/** @returns {Settings} */
function get() {
  if (cache) return cache;
  /** @type {Record<string, unknown>} */
  let saved = {};
  try { if (file && fs.existsSync(file)) saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { saved = {}; }
  cache = { ...DEFAULTS, ...saved, ...(edition.claudeOnly() ? edition.FIXED : {}) };
  return cache;
}

/** @param {Record<string, unknown>} patch @returns {Settings} */
function set(patch) {
  /** @type {Settings} */
  const next = { ...get() };
  for (const [k, v] of Object.entries(patch || {})) if (k in DEFAULTS && !(edition.claudeOnly() && k in edition.FIXED)) next[k] = v;
  cache = next;
  if (file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(next, null, 2), 'utf8');
  }
  return next;
}

/** @param {string} folder */
function addRecent(folder) {
  const r = [folder, ...get().recent.filter((/** @type {string} */ x) => x !== folder)].slice(0, 12);
  return set({ recent: r });
}

module.exports = { init, get, set, addRecent, DEFAULTS };
