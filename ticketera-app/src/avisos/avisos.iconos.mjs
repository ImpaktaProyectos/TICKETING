// Nombres de los iconos que existen en crm/ui.jsx (para que la prueba avise si un aviso usa uno que no existe)
import { readFileSync } from "node:fs";
const s = readFileSync(new URL("../crm/ui.jsx", import.meta.url), "utf8"), i = s.indexOf("export const ICONS = {");
export const ICONS_TXT = new Set([...s.slice(i, s.indexOf("\n};", i)).matchAll(/(?:^|[,{\s])(\w+): "M/g)].map((m) => m[1]));
