// Genera los íconos de la marca a partir de src/app/icon.svg (correr después de cambiarlo):
//   ./run.sh node scripts/generate-icons.mjs
// - src/app/favicon.ico: 16, 32 y 48 px (navegadores viejos y la pestaña de Windows).
// - src/app/apple-icon.png: 180 px, con margen y fondo (pantalla de inicio de iOS).
// - public/icon-192.png y public/icon-512.png: los del manifiesto (Android, "Agregar a inicio").
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const svg = await readFile("src/app/icon.svg");
const png = (size) => sharp(svg, { density: 72 * (size / 64) * 2 }).resize(size, size).png().toBuffer();

// ICO con imágenes PNG adentro (lo aceptan todos los navegadores desde Windows Vista).
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map(png));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((size, i) => {
  const entry = 6 + 16 * i;
  header.writeUInt8(size, entry);
  header.writeUInt8(size, entry + 1);
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(images[i].length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += images[i].length;
});
await writeFile("src/app/favicon.ico", Buffer.concat([header, ...images]));

// iOS recorta las esquinas solo: va cuadrado, con el verde de fondo hasta el borde.
const square = Buffer.from(svg.toString().replace('rx="15"', 'rx="0"'));
await writeFile("src/app/apple-icon.png", await sharp(square, { density: 72 * (180 / 64) * 2 }).resize(180, 180).png().toBuffer());

for (const size of [192, 512]) await writeFile(`public/icon-${size}.png`, await png(size));
console.log("Íconos generados.");
