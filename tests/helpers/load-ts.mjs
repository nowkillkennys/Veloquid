import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Module, { createRequire } from 'node:module';
import ts from 'typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
/** Isolated CommonJS module graph, transpiled entirely in memory. Overrides map
 * module specifiers or repository-relative paths to synthetic exports. */
export function loadTs(relativePath, overrides = {}) {
  const cache = new Map();
  function load(filename) {
    filename = resolve(filename);
    const relative = filename.slice(root.length + 1);
    if (Object.hasOwn(overrides, relative)) return overrides[relative];
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = new Module(filename);
    cache.set(filename, module);
    module.filename = filename;
    module.paths = Module._nodeModulePaths(dirname(filename));
    const nativeRequire = createRequire(filename);
    module.require = (specifier) => {
      if (Object.hasOwn(overrides, specifier)) return overrides[specifier];
      if (specifier === 'server-only') return {};
      if (specifier.startsWith('@/') || specifier.startsWith('.')) {
        let target = specifier.startsWith('@/') ? resolve(root, specifier.slice(2)) : resolve(dirname(filename), specifier);
        if (!extname(target)) target = [target + '.ts', target + '.tsx', resolve(target, 'index.ts')].find(existsSync) ?? target;
        if (/\.tsx?$/.test(target)) return load(target);
      }
      return nativeRequire(specifier);
    };
    const result = ts.transpileModule(readFileSync(filename, 'utf8'), {
      fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    });
    module._compile(result.outputText, filename);
    module.loaded = true;
    return module.exports;
  }
  return load(resolve(root, relativePath));
}
