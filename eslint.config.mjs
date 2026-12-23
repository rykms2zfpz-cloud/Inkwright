// ESLint flat config (HANDOFF Part 10.3). Main process = CommonJS on Node; renderer = ESM + JSX in the browser.
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig } from 'eslint/config';

export default defineConfig([
  { ignores: ['dist/', 'release/', 'node_modules/', 'coverage/'] },
  js.configs.recommended,
  {
    rules: {
      // An empty catch is allowed only with a comment saying why ignoring the error is safe (AGENTS.md).
      'no-empty': ['error', { allowEmptyCatch: false }],
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
    },
  },
  {
    files: ['electron/**/*.cjs', 'scripts/**/*.cjs', 'tools/**/*.cjs', 'studio/**/*.cjs', 'test/**/*.cjs', '.claude/**/*.cjs', '*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } },
  },
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    ...reactHooks.configs.flat.recommended,
  },
  {
    // The views get rebuilt in M3 (new shell). Until then these React Compiler findings are warnings, so a refactor
    // of working autosave/effect code doesn't sneak into a storage milestone. Raise to "error" in M3.
    files: ['src/**/*.{js,jsx}'],
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
    },
  },
  {
    files: ['*.{js,mjs}', 'test/**/*.{js,mjs}', 'scripts/**/*.mjs', 'tools/**/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // E2E tests run code inside the app window too (page.evaluate).
    files: ['test/e2e/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
]);
