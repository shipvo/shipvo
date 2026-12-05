import { defineConfig } from "vitest/config";

// Real-browser tests only. Unit tests run with `node --test` (see the "test" script).
export default defineConfig({ test: { include: ["e2e/**/*.e2e.test.mjs"], testTimeout: 30000, expect: { poll: { timeout: 10000 } }, hookTimeout: 60000, fileParallelism: false } });
