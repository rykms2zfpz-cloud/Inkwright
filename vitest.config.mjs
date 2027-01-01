// Unit, property and fault-injection tests (HANDOFF Part 11.1). Everything runs in Node; no browser, no AI calls.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.{js,mjs}'],
    environment: 'node',
    globalSetup: ['./test/ownTemp.mjs'],
    // Windows: antivirus and the search indexer make temp-folder file I/O slow now and then.
    testTimeout: 20000,
  },
});
