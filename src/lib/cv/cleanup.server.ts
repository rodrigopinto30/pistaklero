import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Borra de Storage los CV de postulaciones que ya no existen (la base los encola al borrarse la
 * postulación: con la oferta, la empresa o la cuenta). Lo corre la tarea diaria, de a tandas.
 * Por las dudas, no borra un archivo que alguna fila todavía use (ni nada, si no puede comprobarlo).
 */
export async function purgeOrphanCvs(batches = 20, size = 50) {
  const admin = createAdminClient();
  let removed = 0;
  for (let batch = 0; batch < batches; batch++) {
    const { data: queued, error } = await admin.from("storage_cleanup").select("id, path").eq("bucket", "cvs").order("id").limit(size);
    if (error) {
      console.error("No se pudo leer la cola de archivos para borrar", { message: error.message });
      break;
    }
    if (!queued?.length) break;
    const paths = queued.map((q) => q.path);
    const [applications, stored] = await Promise.all([
      admin.from("application_cvs").select("path").in("path", paths),
      admin.from("candidate_cvs").select("path").in("path", paths),
    ]);
    // Si no se pudo comprobar qué sigue en uso, no se borra nada (mejor un archivo de más que uno de menos).
    if (applications.error || stored.error) {
      console.error("No se pudo comprobar qué CV siguen en uso", { message: (applications.error ?? stored.error)!.message });
      break;
    }
    const inUse = new Set([...applications.data, ...stored.data].map((row) => row.path));
    const orphans = paths.filter((path) => !inUse.has(path));
    if (orphans.length) {
      const { error: removeError } = await admin.storage.from("cvs").remove(orphans);
      if (removeError) {
        console.error("No se pudieron borrar CV huérfanos", { message: removeError.message });
        break;
      }
    }
    await admin.from("storage_cleanup").delete().in("id", queued.map((q) => q.id));
    removed += orphans.length;
  }
  return removed;
}
