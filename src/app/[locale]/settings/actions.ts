"use server";

import { getTranslations } from "next-intl/server";
import { flash } from "@/lib/flash.server";
import { refresh } from "next/cache";
import { z } from "zod";
import { getCurrentProfile, signedInRecently } from "@/lib/auth/session";
import { errorState, type FormState, successState } from "@/lib/forms";
import { deleteAccountAndData } from "@/lib/account/delete.server";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "@/i18n/navigation";
import { parseLocale } from "@/i18n/locale";

const preferencesSchema = z.object({
  emailLocale: z.enum(["es", "en"]),
  emailNotifications: z.boolean(),
});

export async function updateAccountPreferences(_prev: FormState, formData: FormData): Promise<FormState> {
  const profile = await getCurrentProfile();
  const parsed = preferencesSchema.safeParse({
    emailLocale: formData.get("emailLocale"),
    emailNotifications: formData.get("emailNotifications") === "on",
  });
  if (!profile || !parsed.success) return errorState({}, {}, "unknown");

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ locale: parsed.data.emailLocale, email_notifications: parsed.data.emailNotifications })
    .eq("id", profile.id);
  if (error) return errorState({}, {}, "unknown");
  refresh();
  return successState();
}

export type DeleteState = { status: "idle" } | { status: "error"; code: "reauth" | "confirm" | "unknown" };

/**
 * Borra la cuenta y, en cascada, todos sus datos. Exige haber ingresado hace menos de 10 minutos:
 * una sesión robada o una compu prestada no alcanzan para borrar la cuenta de alguien.
 */
export async function deleteAccount(_prev: DeleteState, formData: FormData): Promise<DeleteState> {
  const locale = parseLocale(formData.get("locale"));
  const profile = await getCurrentProfile();
  if (!profile) return { status: "error", code: "unknown" };
  // La palabra que se escribe en el diálogo ("ELIMINAR" o "DELETE", según el idioma de la página).
  const word = (await getTranslations({ locale, namespace: "Settings.delete" }))("word");
  if (String(formData.get("confirmWord") ?? "").trim() !== word) return { status: "error", code: "confirm" };
  if (!(await signedInRecently(10))) return { status: "error", code: "reauth" };

  if (!(await deleteAccountAndData(profile.id, { actorId: profile.id, action: "account.deleted" }))) {
    return { status: "error", code: "unknown" };
  }

  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  await flash("accountDeleted");
  refresh();
  return redirect({ href: "/", locale });
}
