/*
 * El formato real de una imagen por sus primeros bytes, ANTES de pasársela a sharp.
 * sharp (libvips) detecta el formato leyendo el archivo con todos sus lectores: SVG (librsvg), HEIF/AVIF
 * (libheif), TIFF, PDF… Un archivo armado para romper uno de esos lectores llegaría a él aunque después
 * lo rechacemos. Mirando la firma primero, solo los lectores de los formatos aceptados ven el archivo.
 * Además se rechaza cualquier archivo con "<svg" al principio: libvips elige el lector con sus propias
 * pruebas y la de SVG solo busca ese texto, así que un "GIF89a…<svg…>" (políglota) podría llegar a librsvg.
 */
export type ImageFormat = "png" | "jpeg" | "webp" | "gif";

export function sniffImageFormat(bytes: Uint8Array): ImageFormat | null {
  if (bytes.length < 12) return null;
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (/<svg/i.test(ascii(0, Math.min(bytes.length, 1024)))) return null;
  if (bytes[0] === 0x89 && ascii(1, 8) === "PNG\r\n\x1a\n") return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") return "gif";
  return null;
}
