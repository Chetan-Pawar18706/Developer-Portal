import { defineConfig } from 'vitest/config';

/**
 * Shared Vitest settings for the Angular CLI unit-test builder.
 * The CLI still owns test discovery and setup files; these options only keep
 * jsdom test execution sequential and predictable on resource-limited machines.
 */
export default defineConfig({
  test: {
    environment: 'jsdom',
    pool: 'forks',
    singleFork: true,
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    setupFiles: ['src/test-setup.ts'],
  },
});
