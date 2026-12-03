/**
 * Lo que se muestra debajo de cada enlace del perfil: el usuario en GitHub ("ana-dev"), el perfil
 * de LinkedIn ("in/ana-perez") o la dirección de la web ("ana.dev/portfolio"). Sin "https://" ni "www.".
 */
export function linkHandle(url: string, kind: "github" | "linkedin" | "website") {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  const host = parsed.host.replace(/^www\./, "");
  const parts = parsed.pathname.split("/").filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  if (kind === "github" && /(^|\.)github\.com$/.test(host) && parts[0]) return parts[0];
  if (kind === "linkedin" && /(^|\.)linkedin\.com$/.test(host) && parts.length >= 2) return `${parts[0]}/${parts[1]}`;
  return [host, ...parts].join("/");
}
