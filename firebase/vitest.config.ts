import { defineConfig } from 'vitest/config';

// Emulator tests include transactions and parallel bursts; a loaded machine can pass 5 seconds.
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], fileParallelism: false, testTimeout: 30_000 },
});
