/**
 * La empresa interna de las ofertas que el admin importa de posteos que no dicen qué empresa busca
 * (companies.is_confidential). No tiene página: se muestra "Empresa confidencial", sin logo ni enlace.
 * Las tarjetas de empleo traen el slug, no el flag: por eso el slug es fijo (lo crea la migración
 * 20261210140000_importar_posteos, en admin_confidential_company).
 */
export const CONFIDENTIAL_COMPANY_SLUG = "empresa-confidencial";

export function isConfidentialCompany(slug: string | null | undefined) {
  return slug === CONFIDENTIAL_COMPANY_SLUG;
}
