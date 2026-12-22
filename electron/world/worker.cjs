// Makes one planet off the main thread, so the window never waits (M16, ADR 079).
const { parentPort, workerData } = require('worker_threads');
const { make } = require('./planet.cjs');

const p = make(workerData.generator, workerData.input);
parentPort?.postMessage(p);
