import { test, expect } from 'vitest';
import { loadedText, modelLine } from '../src/ollamaInfo.js';

test('a model fully on the graphics card says so plainly', () => {
  expect(loadedText({ gpu: 1 })).toBe('Loaded · all on the graphics card');
});

test('a model that spilled into system memory warns that it is slower', () => {
  expect(loadedText({ gpu: 0.62 })).toBe('Loaded · 62% on the graphics card, the rest in system memory (slower)');
  expect(loadedText({ gpu: 0 })).toBe('Loaded · in system memory only (much slower)');
});

test('a model line shows size, parameters and quantization when known', () => {
  expect(modelLine({ name: 'mistral-nemo:12b', sizeGB: 7.1, params: '12.2B', quant: 'Q4_K_M' })).toBe('mistral-nemo:12b · 12.2B · Q4_K_M · 7.1 GB');
  expect(modelLine({ name: 'x', sizeGB: 0 })).toBe('x');
});
