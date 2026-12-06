// Plain words for what Ollama reports (/api/tags and /api/ps), for Settings › AI.

/** @param {{ gpu: number }} loaded the /api/ps entry (gpu = share of the model in graphics memory) */
export function loadedText({ gpu }) {
  if (gpu >= 0.995) return 'Loaded · all on the graphics card';
  if (gpu <= 0.005) return 'Loaded · in system memory only (much slower)';
  return `Loaded · ${Math.round(gpu * 100)}% on the graphics card, the rest in system memory (slower)`;
}

/** @param {{ name: string, sizeGB?: number, params?: string, quant?: string }} m */
export function modelLine(m) {
  return [m.name, m.params, m.quant, m.sizeGB ? `${m.sizeGB} GB` : ''].filter(Boolean).join(' · ');
}
