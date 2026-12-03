// Copia a public/flags las banderas de los países que se pueden elegir (country-flag-icons, MIT).
// Son imágenes: se ven igual en todos los sistemas (los emojis de bandera no se ven en Windows).
// Uso: ./run.sh node scripts/copy-flags.mjs
import { copyFile, mkdir, readFile } from "node:fs/promises";

const geo = await readFile(new URL("../src/lib/geo.ts", import.meta.url), "utf8");
const block = geo.match(/COUNTRY_CODES = \[([\s\S]*?)\]/)[1];
const codes = [...block.matchAll(/"([A-Z]{2})"/g)].map((m) => m[1]);
const out = new URL("../public/flags/", import.meta.url);
await mkdir(out, { recursive: true });
for (const code of codes) {
  await copyFile(new URL(`../node_modules/country-flag-icons/3x2/${code}.svg`, import.meta.url), new URL(`${code.toLowerCase()}.svg`, out));
}
console.log(`${codes.length} banderas en public/flags`);
