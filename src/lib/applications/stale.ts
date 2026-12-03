/** ¿Pasaron más de 30 días sin novedades en "Me postulé" o "Me contactaron"? Entonces se sugiere "Sin respuesta". */
export function isStaleExternal(stage: string, stageChangedAt: string, now = Date.now()) {
  return (stage === "applied" || stage === "contacted") && now - new Date(stageChangedAt).getTime() > 30 * 24 * 60 * 60 * 1000;
}
