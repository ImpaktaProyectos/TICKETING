// Fallos que tumban una pantalla y que la compilación NO detecta: usar algo sin importarlo, hooks mal puestos,
// código que las reglas de seguridad de la web (CSP) bloquean y ventanas grises del navegador.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { ESLint } from "eslint";
import react from "eslint-plugin-react";
import hooks from "eslint-plugin-react-hooks";
import globals from "globals";
let n = 0; const ok = async (name, f) => { await f(); n++; console.log("✓", name); };
const app = new URL("..", import.meta.url).pathname;

await ok("no se usa nada sin importar ni definir, y los hooks están bien puestos", async () => {
  const eslint = new ESLint({ cwd: app, overrideConfigFile: true, overrideConfig: [{
    files: ["src/**/*.{js,jsx}"], plugins: { react, "react-hooks": hooks }, linterOptions: { reportUnusedDisableDirectives: false },
    languageOptions: { ecmaVersion: 2024, sourceType: "module", parserOptions: { ecmaFeatures: { jsx: true } }, globals: globals.browser },
    rules: { "no-undef": 2, "react/jsx-no-undef": 2, "react/jsx-uses-vars": 2, "react-hooks/rules-of-hooks": 2, "react/jsx-key": 2, "react/jsx-no-duplicate-props": 2,
      "no-dupe-keys": 2, "no-dupe-else-if": 2, "no-unreachable": 2, "no-const-assign": 2, "no-import-assign": 2, "no-unsafe-optional-chaining": 2, "use-isnan": 2, "valid-typeof": 2 } }] });
  const malos = (await eslint.lintFiles(["src"])).flatMap(r => r.messages.filter(m => m.severity === 2).map(m => `${r.filePath.replace(app, "")}:${m.line} ${m.message.split("\n")[0]}`));
  assert.deepEqual(malos, [], "\n" + malos.join("\n"));
});

const csp = JSON.parse(readFileSync(join(app, "vercel.json"), "utf8")).headers.flatMap(h => h.headers).find(h => h.key === "Content-Security-Policy").value;
await ok("ninguna página lleva código ni archivos de fuera que la CSP bloquee", () => {
  for (const f of ["index.html", "publico.html", "public/legal.html", "public/404.html"]) {
    const s = readFileSync(join(app, f), "utf8").replace(/<!--[\s\S]*?-->/g, "");
    if (!/script-src[^;]*unsafe-inline/.test(csp)) for (const m of s.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/g)) assert.match(m[1], /ld\+json/, `${f}: hay un <script> escrito dentro de la página; la CSP no lo ejecuta. Ponlo en un archivo de public/`);
    for (const m of s.matchAll(/<(?:script|link)[^>]*(?:src|href)="https:\/\/([^/"]+)[^>]*>/g)) if (/<script|stylesheet|preload/.test(m[0])) assert.ok(csp.includes(m[1]), `${f}: ${m[1]} no está permitido por la CSP`);
  }
});

const archivos = (d) => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? archivos(p) : /\.jsx?$/.test(f) ? [p] : []; });
await ok("las confirmaciones usan la ventana de la app (confirmar.jsx), no la gris del navegador", () => {
  const malos = archivos(join(app, "src")).filter(p => !p.includes("/src/web/") && !p.endsWith("confirmar.jsx") && /window\.(confirm|alert)\(/.test(readFileSync(p, "utf8")));
  assert.deepEqual(malos, []);
  const sinEsperar = archivos(join(app, "src")).filter(p => !p.endsWith("confirmar.jsx") && /(?<!await |function |\w|\.)confirmar\([`"]/.test(readFileSync(p, "utf8")));
  assert.deepEqual(sinEsperar, [], "Falta «await» delante de confirmar(): siempre daría que sí");
});
console.log(`\n${n} comprobaciones de código correctas`);
