import { build } from "esbuild";

await build({
  entryPoints: ["src/api/handler.ts"],
  platform: "node",
  target: "node24",
  bundle: true,
  outfile: "dist/lambda/index.cjs",
});
