import { test, expect } from 'vitest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { parseNvidiaSmi, adviceFor } = require('../electron/core/hardware.cjs');

test('reads nvidia-smi output (name, total and used VRAM in MiB)', () => {
  expect(parseNvidiaSmi('NVIDIA GeForce RTX 3080 Ti, 12288, 1203\r\n')).toEqual([{ name: 'NVIDIA GeForce RTX 3080 Ti', vramMB: 12288, usedMB: 1203 }]);
  expect(parseNvidiaSmi('A, 8192, 0\nB, 24576, 100\n')).toHaveLength(2);
  expect(parseNvidiaSmi('')).toEqual([]);
  expect(parseNvidiaSmi('garbage line\n')).toEqual([]);
});

const pc = (vramMB, ramGB = 32) => ({ gpus: vramMB ? [{ name: 'GPU', vramMB, usedMB: 0 }] : [], ramGB });

test('12 GB and more: a 12B writer at Q5_K_M (HANDOFF 0.3)', () => {
  const a = adviceFor(pc(12288));
  expect(a.tier).toBe('12gb');
  expect(a.writer.quant).toBe('Q5_K_M');
  expect(a.writer.model).toMatch(/12b.*q5_K_M/);
});

test('8 to 11 GB: the same 12B at Q4_K_M', () => {
  const a = adviceFor(pc(8192));
  expect(a.tier).toBe('8gb');
  expect(a.writer.quant).toBe('Q4_K_M');
});

test('under 8 GB or no NVIDIA card: a small 8B model, or Claude only', () => {
  expect(adviceFor(pc(6144)).tier).toBe('small');
  const none = adviceFor(pc(0));
  expect(none.tier).toBe('none');
  expect(none.writer.model).toMatch(/8b/);
  expect(none.note).toMatch(/Claude/);
});

test('the biggest card counts when there are several', () => {
  expect(adviceFor({ gpus: [{ name: 'a', vramMB: 4096, usedMB: 0 }, { name: 'b', vramMB: 12288, usedMB: 0 }], ramGB: 32 }).tier).toBe('12gb');
});
