// Bundles the sandbox pool worker (src/core/scripts/worker-entry.ts) into one script that
// src/core/scripts/workers.ts starts with `new Worker(source, { eval: true })`, so the worker needs
// no file of its own next to whichever server, standalone or CLI bundle loads it.
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dynamicModule = path.join(root, "src/core/variables/dynamic.ts");
const result = await build({
  absWorkingDir: root,
  entryPoints: ["src/core/scripts/worker-entry.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  minify: true,
  write: false,
  legalComments: "inline",
  metafile: true,
  plugins: [
    {
      name: "sandbox-worker",
      setup(build) {
        // QuickJS stays an external package: the main thread passes the file URL of its ES module entry
        // (standalone output keeps only that build). Bundled code only calls getQuickJS(), which is async.
        build.onResolve({ filter: /^quickjs-emscripten$/ }, () => ({
          path: "quickjs-emscripten",
          namespace: "sandbox-worker",
        }));
        build.onLoad({ filter: /^quickjs-emscripten$/, namespace: "sandbox-worker" }, () => ({
          contents:
            'let quickjs; exports.getQuickJS = () => (quickjs ??= import(require("node:worker_threads").workerData.quickjs)).then((m) => m.getQuickJS());',
          loader: "js",
        }));
        // The worker never starts workers of its own.
        build.onResolve({ filter: /\/worker\.generated$/ }, () => ({
          path: "worker.generated",
          namespace: "sandbox-worker",
        }));
        build.onLoad({ filter: /^worker\.generated$/, namespace: "sandbox-worker" }, () => ({
          contents: 'export const WORKER_SOURCE = "";',
          loader: "js",
        }));
        // Dynamic variables come from the main thread, so Faker is not bundled into every worker.
        build.onResolve({ filter: /\/dynamic$/ }, async (args) => {
          if (args.pluginData === "sandbox-worker") return undefined;
          const resolved = await build.resolve(args.path, {
            kind: args.kind,
            importer: args.importer,
            resolveDir: args.resolveDir,
            pluginData: "sandbox-worker",
          });
          if (resolved.path !== dynamicModule) return resolved;
          return { path: path.join(root, "src/core/scripts/worker-dynamic.ts") };
        });
      },
    },
  ],
});
// Guard the size: Faker (dynamic variables) and the app layers must never reach the worker.
const inputs = Object.keys(result.metafile.inputs);
const forbidden = inputs.filter((file) => /node_modules\/@faker-js|^src\/(server|app)\//.test(file));
if (forbidden.length) throw new Error(`Sandbox worker must not bundle ${forbidden.join(", ")}`);
if (process.env.SANDBOX_WORKER_INPUTS) console.log(inputs.join("\n"));
const output = new URL("../src/core/scripts/worker.generated.ts", import.meta.url);
const source = `// Rebuild with npm run build:sandbox.\nexport const WORKER_SOURCE = ${JSON.stringify(result.outputFiles[0].text)};\n`;
if ((await readFile(output, "utf8").catch(() => "")) !== source) await writeFile(output, source);
