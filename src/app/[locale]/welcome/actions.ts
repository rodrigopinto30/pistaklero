"use server";

import { redirect as nextRedirect } from "next/navigation";
import { safeNextPath } from "@/lib/auth/redirect";
import { withoutAttempt } from "@/lib/pending/attempt";
import { runPendingAction } from "@/lib/pending/run";
import { flash } from "@/lib/flash.server";
import { refresh } from "next/cache";
import { after } from "next/server";
import { importAvatarFromProvider } from "@/lib/account/avatar";
import { getCurrentUser } from "@/lib/auth/session";
import { providerPhotoFrom } from "@/lib/auth/provider-photo";
import { redirect } from "@/i18n/navigation";
import { parseLocale } from "@/i18n/locale";
import { createClient } from "@/lib/supabase/server";
import { type OnboardingField, onboardingSchema } from "@/lib/validation/onboarding";

type FormValues = Partial<Record<OnboardingField, string>>;

export type OnboardingState =
  | { status: "idle" }
  | {
      status: "error";
      fieldErrors: Partial<Record<OnboardingField, true>>;
      formError?: "company_exists" | "company_unclaimed" | "unknown";
      values: FormValues;
      /** Si había marcado "Usar mi foto de Google/GitHub" (se conserva después de un error). */
      usePhoto: boolean;
    };

const FIELDS: OnboardingField[] = ["role", "firstName", "middleName", "lastName", "headline", "companyName", "websiteUrl"];

export async function completeOnboarding(
  _previous: OnboardingState,
  formData: FormData
): Promise<OnboardingState> {
  const locale = parseLocale(formData.get("locale"));
  const areas = formData.getAll("areas").map(String);
  const values: FormValues = {
    ...Object.fromEntries(FIELDS.map((field) => [field, String(formData.get(field) ?? "")])),
    // Las áreas (casillas) se conservan como lista separada por comas después de un error.
    areas: areas.join(","),
  };
  const usePhoto = formData.get("useProviderPhoto") === "1";

  const parsed = onboardingSchema.safeParse({ ...values, areas });
  if (!parsed.success) {
    const fieldErrors: Partial<Record<OnboardingField, true>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (typeof field === "string" && (field === "areas" || (FIELDS as string[]).includes(field))) {
        fieldErrors[field as OnboardingField] = true;
      }
    }
    // Sin rol elegido, el error es del rol.
    if (!values.role) fieldErrors.role = true;
    return { status: "error", fieldErrors, values, usePhoto };
  }

  const supabase = await createClient();
  const data = parsed.data;
  const { error } =
    data.role === "candidate"
      ? await supabase.rpc("onboard_candidate", {
          p_first_name: data.firstName,
          p_middle_name: data.middleName,
          p_last_name: data.lastName,
          p_headline: data.headline,
          p_locale: locale,
          p_areas: data.areas,
        })
      : await supabase.rpc("onboard_recruiter", {
          p_first_name: data.firstName,
          p_middle_name: data.middleName,
          p_last_name: data.lastName,
          p_company_name: data.companyName,
          p_website_url: data.websiteUrl ?? "",
          p_locale: locale,
        });

  if (error) {
    if (error.message === "already_onboarded") return redirect({ href: "/", locale });
    if (error.message === "company_exists" || error.message === "company_unclaimed") {
      return { status: "error", fieldErrors: { websiteUrl: true }, formError: error.message, values, usePhoto };
    }
    console.error("La bienvenida falló", { code: error.code, message: error.message });
    return { status: "error", fieldErrors: {}, formError: "unknown", values, usePhoto };
  }

  // Si entró con Google o GitHub y eligió usar esa foto, queda como foto de perfil (después de responder).
  // Es la misma foto que vio en el formulario (solo de Google o GitHub).
  const user = usePhoto ? await getCurrentUser() : null;
  const photo = providerPhotoFrom(user?.avatarUrl);
  if (user && photo) {
    const { id } = user;
    after(() => importAvatarFromProvider(id, photo.url));
  }

  await flash("welcome");
  // El encabezado (en el layout) tiene que dejar de mostrar "Completá tu registro".
  refresh();
  // Si había tocado "me gusta" o "guardar" antes de tener cuenta, se completa y vuelve a esa página
  // (el aviso de la acción reemplaza al de bienvenida). Si venía de otro lado (postularse, publicar), vuelve ahí.
  const back = (await runPendingAction(supabase)) ?? (formData.get("next") ? withoutAttempt(safeNextPath(formData.get("next"), "")) : "");
  if (back) nextRedirect(back);
  // Cada rol sigue en su espacio: la candidata arma su perfil y la empresa va a su panel.
  // La empresa sigue directo a armar su página (un solo formulario con "Finalizar registro").
  return redirect({ href: data.role === "candidate" ? "/profile" : "/dashboard/company", locale });
}
