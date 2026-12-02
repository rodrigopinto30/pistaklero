/**
 * Dónde sirven Google y GitHub las fotos de perfil. La CSP (img-src) permite solo estos orígenes,
 * así que es también la lista de fotos que se pueden mostrar en la bienvenida.
 */
export const PROVIDER_PHOTO_ORIGINS = {
  "https://lh3.googleusercontent.com": "Google",
  "https://avatars.githubusercontent.com": "GitHub",
} as const;

export type ProviderPhoto = { url: string; provider: string };

/**
 * La foto de la cuenta de Google o GitHub (la que llega en los metadatos al ingresar), con el
 * nombre del proveedor para el texto. null si no hay foto o si no viene de uno de esos orígenes.
 */
export function providerPhotoFrom(url: string | null | undefined): ProviderPhoto | null {
  if (!url) return null;
  let origin: string;
  try {
    origin = new URL(url).origin;
  } catch {
    return null;
  }
  const provider = PROVIDER_PHOTO_ORIGINS[origin as keyof typeof PROVIDER_PHOTO_ORIGINS];
  return provider ? { url, provider } : null;
}
