import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  envDir: false,
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['test/live/**/*.live-spec.ts'],
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 150_000,
    hookTimeout: 75_000,
    retry: 0
  }
});
