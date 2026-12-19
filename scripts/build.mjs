import { build } from "esbuild";
import { copyFile, readFile } from "node:fs/promises";

await build({
  entryPoints: ["src/api/handler.ts"],
  platform: "node",
  target: "node24",
  bundle: true,
  outfile: "dist/lambda/index.cjs",
});
const notice = async (pkg) => {
  const license = await readFile("node_modules/" + pkg + "/LICENSE", "utf8");
  return "/*! " + pkg + "\n" + license + "*/";
};
await build({
  entryPoints: ["src/web/main.tsx"],
  footer: {
    css: await notice("@fontsource-variable/inter"),
    js: await notice("lucide-react"),
  },
  bundle: true,
  minify: true,
  loader: { ".woff2": "dataurl", ".svg": "dataurl" },
  legalComments: "eof",
  outfile: "dist/public/app.js",
});
await copyFile("src/web/index.html", "dist/public/index.html");
