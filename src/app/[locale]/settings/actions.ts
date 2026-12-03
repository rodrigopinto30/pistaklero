"use server";

import { flash } from "@/lib/flash.server";
import { refresh } from "next/cache";
import { z } from "zod";
import { getCurrentProfile, getCurrentUser } from "@/lib/auth/session";
import { clearFailures, minutesToWait, registerFailure } from "@/lib/auth/throttle";
import { createAdminClient } from "@/lib/supabase/admin";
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

export type DeleteState =
  | { status: "idle" }
  | { status: "error"; attempt: number; code: "missing_password" | "wrong_password" | "no_password" | "unknown" }
  | { status: "error"; attempt: number; code: "rate_limited"; minutes: number };

/**
 * Borra la cuenta y, en cascada, todos sus datos. Pide la contraseña actual: una sesión robada o una
 * compu prestada no alcanzan para borrar la cuenta de alguien (OWASP ASVS V6: reautenticar antes de
 * una acción grave). Los fallos cuentan para el mismo límite de intentos que el ingreso.
 */
export async function deleteAccount(_prev: DeleteState, formData: FormData): Promise<DeleteState> {
  const locale = parseLocale(formData.get("locale"));
  const attempt = Date.now();
  const [profile, user] = await Promise.all([getCurrentProfile(), getCurrentUser()]);
  if (!profile || !user?.email) return { status: "error", attempt, code: "unknown" };
  const password = String(formData.get("password") ?? "");
  if (!password) return { status: "error", attempt, code: "missing_password" };

  const minutes = await minutesToWait(user.email);
  if (minutes > 0) return { status: "error", attempt, code: "rate_limited", minutes };
  const { data: check, error } = await createAdminClient().rpc("check_user_password", { p_user_id: user.id, p_password: password });
  if (error) return { status: "error", attempt, code: "unknown" };
  if (check === "none") return { status: "error", attempt, code: "no_password" };
  if (check !== "ok") {
    await registerFailure(user.email);
    return { status: "error", attempt, code: "wrong_password" };
  }
  await clearFailures(user.email);

  if (!(await deleteAccountAndData(profile.id, { actorId: profile.id, action: "account.deleted" }))) {
    return { status: "error", attempt, code: "unknown" };
  }

  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  await flash("accountDeleted");
  refresh();
  return redirect({ href: "/", locale });
}
