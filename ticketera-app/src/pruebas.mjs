// Pasa TODAS las pruebas (*.test.mjs) a la vez. Una prueba nueva entra sola: no hay que apuntarla en ninguna lista.
// Uso: npm test   ·   solo algunas: npm test -- stock cajas
import { spawn } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { cpus } from "node:os";
import { join, relative } from "node:path";
const raiz = new URL(".", import.meta.url).pathname, filtro = process.argv.slice(2);
const buscar = (d) => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? buscar(p) : f.endsWith(".test.mjs") ? [p] : []; });
const cola = buscar(raiz).filter(p => !filtro.length || filtro.some(f => p.includes(f))), total = cola.length, fallos = [];
if (!total) { console.error("No hay ninguna prueba con ese nombre"); process.exit(1); }
const pasar = (p) => new Promise(fin => {
  let salida = ""; const h = spawn(process.execPath, [p], { cwd: join(raiz, "..") });
  h.stdout.on("data", d => { salida += d; }); h.stderr.on("data", d => { salida += d; });
  h.on("close", c => { console.log(`${c ? "✗" : "✓"} ${relative(raiz, p)}`); if (c) { fallos.push(p); console.log(salida); } fin(); });
});
await Promise.all(Array.from({ length: Math.min(4, Math.max(1, cpus().length)) }, async () => { while (cola.length) await pasar(cola.shift()); }));
console.log(fallos.length ? `\n${fallos.length} de ${total} pruebas con fallos` : `\n${total} archivos de pruebas correctos`);
process.exit(fallos.length ? 1 : 0);
