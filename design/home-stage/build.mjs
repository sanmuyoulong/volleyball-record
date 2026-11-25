import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { copyFile, readFile } from "node:fs/promises";

const dir = dirname(fileURLToPath(import.meta.url));
const modules = resolve(process.env.STAGE_NODE_MODULES || join(dir, "node_modules"));
const esbuild = createRequire(import.meta.url)(join(modules, "esbuild"));
const kit = process.env.STAGESHOW_DIR || join(homedir(), ".codex", "skills", "stageshow");
await esbuild.build({
  entryPoints: [join(dir, "scene.jsx")], outfile: join(dir, "../../src/home-stage.js"),
  bundle: true, format: "esm", minify: true, jsx: "automatic", legalComments: "eof",
  banner: { js: "/*! Stageshow\n" + await readFile(join(kit, "LICENSE"), "utf8") + "\nReact and React DOM\n" + await readFile(join(modules, "react", "LICENSE"), "utf8") + "\n*/" },
  nodePaths: [modules], alias: { "stageshow-stage": join(kit, "kit", "stage.tsx") },
  define: { "process.env.NODE_ENV": '"production"' }
});
await copyFile(join(kit, "LICENSE"), join(dir, "Stageshow-LICENSE.txt"));
