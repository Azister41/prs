import { defineConfig } from 'vitest/config';
import path from 'node:path';

export const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgresql://prs:prs@localhost:5432/prs_test?schema=public';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/globalSetup.ts'],
    fileParallelism: false, // semua file berbagi satu database test
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: { DATABASE_URL: TEST_DB, JWT_SECRET: 'test-secret-yang-cukup-panjang-123456', NODE_ENV: 'test' },
  },
});
