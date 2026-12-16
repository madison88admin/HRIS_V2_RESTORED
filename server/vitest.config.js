import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    pool: 'forks',
    environment: 'node',
    setupFiles: ['src/tests/helpers/testSetup.js'],
    // These are Node's built-in test-runner suites; execute via `npm run test:node`.
    // Vitest treating them as suites causes false discovery and loader failures.
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.{idea,git,cache,output,temp}/**',
      'src/tests/**/*.node.test.mjs',
    ],
  },
});
