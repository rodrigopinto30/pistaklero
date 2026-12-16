/**
 * Las ofertas que el equipo de Pistaklero importa de otros sitios quedan a nombre de la empresa oficial,
 * pero son de otra: el nombre va escrito en la oferta (`external_employer` + `employer_name`), sin ficha,
 * página, logo ni enlace. Sin nombre (el posteo no lo dice), es una empresa confidencial.
 *
 * `company` es la ficha a mostrar (con enlace y logo), o null si es externa.
 */
export function employerOf<C extends { name: string }>(job: { external_employer: boolean; employer_name: string | null; companies: C | null }, confidentialLabel: string) {
  if (job.external_employer) return { name: job.employer_name ?? confidentialLabel, company: null };
  return { name: job.companies?.name ?? "", company: job.companies };
}
