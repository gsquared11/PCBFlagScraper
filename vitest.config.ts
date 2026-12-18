import { existsSync } from "node:fs";
import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Keep any local .env out of tests.
process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = "false";

// Run against the schema owner in a multi-repository workspace. A standalone
// checkout (including CI) stays offline and uses its reviewed fixture.
const viewer = path.resolve(import.meta.dirname, "../PCBFlagVisualizer");
const migrations = process.env.VIEWER_MIGRATIONS ??
  (existsSync(viewer) ? path.join(viewer, "migrations") : path.join(import.meta.dirname, "test/schema"));

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      remoteBindings: false,
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations(migrations),
        },
      },
    })),
  ],
  test: {
    include: ["test/*.test.ts"],
    setupFiles: ["./test/apply-migrations.ts"],
  },
});
