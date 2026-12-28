import type { Metadata } from "next";
import { redirect as redirectTo } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { GatedNotice } from "@/components/auth/gated-notice";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { parseGatedKind } from "@/lib/auth/gated";
import { safeNextPath } from "@/lib/auth/redirect";
import { welcomeDestination } from "@/lib/auth/redirects.server";
import { withoutAttempt } from "@/lib/pending/attempt";
import { getCurrentProfile, getCurrentUser } from "@/lib/auth/session";
import { Link, redirect } from "@/i18n/navigation";
import { SignInForm } from "@/components/auth/auth-forms";
import { Emoji } from "@/components/emoji";
import { BackLink } from "@/components/back-link";
import { FitScreen } from "@/components/fit-screen";

const CALLBACK_ERRORS = ["callback", "link_expired"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Auth");
  return { title: t("metaTitle"), robots: { index: false } };
}

export default async function SignInPage({ searchParams }: PageProps<"/[locale]/sign-in">) {
  const locale = await getLocale();
  const params = await searchParams;
  const user = await getCurrentUser();
  if (user) {
    const profile = await getCurrentProfile();
    // Con la sesión ya abierta, "ingresar" lleva adonde se quería ir (el navegador puede haber guardado el salto de un
    // visitante a esta pantalla: el detalle de un empleo, antes de ingresar), o al inicio.
    const requested = withoutAttempt(safeNextPath(params.next, ""));
    // Sin el alta terminada, la bienvenida recuerda adónde quería ir y vuelve ahí al terminar (la misma regla que al ingresar).
    if (!profile) redirectTo(welcomeDestination(requested || `/${locale}`));
    // Solo páginas: nunca una ruta /api/ (aceptar una invitación o salir, por ejemplo, no se dispara desde un enlace de ingreso).
    if (requested && !requested.startsWith("/api/")) redirectTo(requested);
    redirect({ href: "/", locale });
  }

  const t = await getTranslations("Auth");
  const next = safeNextPath(params.next, `/${locale}`);
  const error = CALLBACK_ERRORS.find((code) => code === params.error);
  // Si venía de un empleo, una empresa, una publicación o un perfil (solo se ven con sesión), se le dice por qué está acá.
  const gated = parseGatedKind(params.motivo);

  return (
    <FitScreen className="flex flex-1 flex-col px-4 pt-8 pb-8">
      {/* "Volver" arriba a la izquierda (donde está en todas las vistas), lejos del formulario. */}
      <div className="mx-auto w-full max-w-6xl">
        <BackLink fallback="/" />
      </div>
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 pt-6">
        <div className="flex flex-col gap-2 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">{t("title")} <Emoji symbol="👋" /></h1>
          <p className="text-muted-foreground">{t("subtitle")}</p>
        </div>

        {gated && <GatedNotice kind={gated} />}

        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
            {t(`errors.${error}`)}
          </p>
        )}

        <OAuthButtons next={next} namespace="Auth" />

        <SignInForm locale={locale} next={next} />

        <p className="text-center text-sm">
          {t("noAccount")}{" "}
          {/* Si venía de algún lado (una invitación, una acción pendiente, un detalle cerrado), el registro vuelve ahí y sabe por qué. */}
          <Link href={{ pathname: "/sign-up", query: { ...(params.next && { next }), ...(gated && { motivo: gated }) } }} className="font-medium text-primary underline underline-offset-4">
            {t("signUp")}
          </Link>
        </p>
      </div>
    </FitScreen>
  );
}
