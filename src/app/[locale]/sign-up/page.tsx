import { Briefcase, Search } from "lucide-react";
import type { Metadata } from "next";
import { redirect as redirectTo } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { GatedNotice } from "@/components/auth/gated-notice";
import { SignUpSteps } from "@/components/auth/sign-up-steps";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { getEnabledOAuthProviders, OAUTH_PROVIDER_NAMES } from "@/lib/auth/providers";
import { getCurrentProfile, getCurrentUser } from "@/lib/auth/session";
import { parseGatedKind } from "@/lib/auth/gated";
import { safeNextPath, safePagePath } from "@/lib/auth/redirect";
import { welcomeDestination } from "@/lib/auth/redirects.server";
import { withoutAttempt } from "@/lib/pending/attempt";
import { parseSignUpRole } from "@/lib/auth/sign-up";
import { getPathname, Link, redirect } from "@/i18n/navigation";
import { SignUpForm } from "@/components/auth/auth-forms";
import { Emoji } from "@/components/emoji";
import { BackLink } from "@/components/back-link";
import { FitScreen } from "@/components/fit-screen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SignUp");
  return { title: t("metaTitle"), robots: { index: false } };
}

/*
 * Registro en tres pasos:
 *   1. ¿Qué buscás? (trabajo o talento)
 *   2. Email y contraseña (o Google/GitHub); el email se confirma con un código de 6 dígitos.
 *   3. Los datos personales, en la bienvenida, con el rol ya elegido.
 * Cada paso es una URL (?role=…): funciona sin JavaScript y con el botón "atrás".
 */
export default async function SignUpPage({ searchParams }: PageProps<"/[locale]/sign-up">) {
  const locale = await getLocale();
  const params = await searchParams;
  if (await getCurrentUser()) {
    if (await getCurrentProfile()) redirect({ href: "/", locale });
    // Sin el alta terminada, la bienvenida recuerda adónde quería ir y vuelve ahí al terminar (la misma regla que al ingresar).
    redirectTo(welcomeDestination(withoutAttempt(safePagePath(params.next, "")) || `/${locale}`));
  }

  const t = await getTranslations("SignUp");
  const role = parseSignUpRole(params.role);
  // Adónde volver después del registro (por ejemplo, aceptar una invitación). Solo rutas propias.
  const returnTo = params.next ? safeNextPath(params.next, "") || undefined : undefined;
  // Si venía de un detalle cerrado (empleo, empresa, publicación o perfil), se le dice por qué tiene que crear la cuenta.
  const gated = parseGatedKind(params.motivo);

  if (!role) {
    // Google (o GitHub) aparece en el paso 2, con el rol ya elegido: acá solo se avisa que viene.
    const providers = new Intl.ListFormat(locale, { type: "disjunction" }).format(
      getEnabledOAuthProviders().map((provider) => OAUTH_PROVIDER_NAMES[provider])
    );
    const options = [
      { role: "candidate", icon: Search, title: t("candidate"), hint: t("candidateHint") },
      { role: "recruiter", icon: Briefcase, title: t("recruiter"), hint: t("recruiterHint") },
    ] as const;
    return (
      <FitScreen className="flex flex-1 flex-col px-4 pt-8 pb-8">
        <div className="mx-auto w-full max-w-6xl">
          <BackLink fallback="/" />
        </div>
        <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-8 pt-6">
          <SignUpSteps current={1} />
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{t("chooseTitle")} <Emoji symbol="🧭" /></h1>
            <p className="text-muted-foreground">{t("chooseSubtitle")}</p>
          </div>
          {gated && <GatedNotice kind={gated} />}
          <ul className="grid gap-3 sm:grid-cols-2">
            {options.map((option) => (
              <li key={option.role}>
                <Link
                  href={{ pathname: "/sign-up", query: { role: option.role, ...(returnTo && { next: returnTo }), ...(gated && { motivo: gated }) } }}
                  className="flex h-full flex-col gap-3 rounded-2xl bg-card p-5 shadow-soft transition-[box-shadow,translate] hover:-translate-y-0.5 hover:shadow-soft-lg"
                >
                  <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <option.icon className="size-5" />
                  </span>
                  <span className="text-lg font-semibold">{option.title}</span>
                  <span className="text-sm text-muted-foreground">{option.hint}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">{t("roleNote")}</p>
          {providers && <p className="text-sm text-muted-foreground">{t("oauthNote", { providers })}</p>}
          <p className="text-sm">
            {t("haveAccount")}{" "}
            <Link href={{ pathname: "/sign-in", query: { ...(returnTo && { next: returnTo }), ...(gated && { motivo: gated }) } }} className="font-medium text-primary underline underline-offset-4">
              {t("signIn")}
            </Link>
          </p>
        </div>
      </FitScreen>
    );
  }

  // Después de Google/GitHub, la bienvenida ya sabe qué eligió (con contraseña, lo lleva el formulario).
  const next = returnTo?.startsWith("/api/team/accept?")
    ? returnTo
    : `${getPathname({ locale, href: "/welcome" })}?${new URLSearchParams(returnTo ? { role, next: returnTo } : { role })}`;

  return (
    <FitScreen className="flex flex-1 flex-col px-4 pt-8 pb-8">
      <div className="mx-auto w-full max-w-6xl">
        <BackLink fallback="/" />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 pt-6">
        <SignUpSteps current={2} />
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{t("emailTitle")} <Emoji symbol="🔐" /></h1>
          <p className="text-muted-foreground">
            {t("chosen", { role: t(role) })}{" "}
            <Link href={{ pathname: "/sign-up", query: { ...(returnTo && { next: returnTo }), ...(gated && { motivo: gated }) } }} className="font-medium text-primary underline underline-offset-4">
              {t("change")}
            </Link>
          </p>
        </div>

        {gated && <GatedNotice kind={gated} />}

        <OAuthButtons next={next} namespace="SignUp" />

        <SignUpForm locale={locale} role={role} next={returnTo} />

        <p className="text-sm">
          {t("haveAccount")}{" "}
          <Link href={{ pathname: "/sign-in", query: { ...(returnTo && { next: returnTo }), ...(gated && { motivo: gated }) } }} className="font-medium text-primary underline underline-offset-4">
            {t("signIn")}
          </Link>
        </p>
      </div>
    </FitScreen>
  );
}
