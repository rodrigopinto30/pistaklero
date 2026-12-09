import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** Carpetas de Storage con archivos de la persona (por su id): se borran con la cuenta. */
const USER_BUCKETS = ["avatars", "candidate-covers", "project-previews", "cvs"] as const;

/**
 * Borra una cuenta y, en cascada, todos sus datos; también sus archivos (foto de perfil, portada, CV y vistas
 * previas de proyectos). Lo usan quien borra su propia cuenta y el admin. Recién cuando se borró
 * queda en el registro de auditoría, que sobrevive a la cuenta (no tiene FK).
 */
export async function deleteAccountAndData(
  userId: string,
  audit: { actorId: string; action: "account.deleted" | "user.deleted"; metadata?: Record<string, string | null> }
) {
  const admin = createAdminClient();
  await Promise.all(
    USER_BUCKETS.map(async (bucket) => {
      const { data: files } = await admin.storage.from(bucket).list(userId, { limit: 1000 });
      if (files?.length) await admin.storage.from(bucket).remove(files.map((f) => `${userId}/${f.name}`));
    })
  );
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    console.error("No se pudo borrar la cuenta", { message: error.message });
    return false;
  }
  await admin.from("audit_log").insert({ actor_id: audit.actorId, action: audit.action, target_type: "user", target_id: userId, metadata: audit.metadata ?? {} });
  return true;
}
