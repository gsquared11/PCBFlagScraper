import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Keep any local .env out of tests.
process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = "false";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      remoteBindings: false,
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          // A byte-for-byte copy of the viewer repository's migration, which
          // owns the schema. Tests apply it to a local D1; nothing here
          // applies it anywhere else.
          TEST_MIGRATIONS: await readD1Migrations(path.join(import.meta.dirname, "test/schema")),
        },
      },
    })),
  ],
  test: {
    include: ["test/*.test.ts"],
    setupFiles: ["./test/apply-migrations.ts"],
  },
});
