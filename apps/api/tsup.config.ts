import { defineConfig } from "tsup";

export default defineConfig({
  entry: { server: "src/server.ts", "setup-storage": "src/scripts/setupStorage.ts" },
  format: ["esm"],
  platform: "node",
  target: "node22",
  sourcemap: true,
  clean: true,
  noExternal: [/^@bhashacheck\//],
});
