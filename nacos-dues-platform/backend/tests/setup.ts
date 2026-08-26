import { config } from "dotenv";
import path from "node:path";

// Loaded via vitest.config.ts `setupFiles`, which Vitest guarantees runs
// before any test file's module graph (including this project's own
// src/config/env.ts, which validates and would otherwise exit the process
// if these were missing) is evaluated.
config({ path: path.resolve(__dirname, ".env.test") });
