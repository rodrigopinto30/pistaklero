"use client";

import { useActionState, useEffect, useLayoutEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { OnboardingField } from "@/lib/validation/onboarding";
import { splitFullName } from "@/lib/validation/person";
import type { SignUpRole } from "@/lib/auth/sign-up";
import type { ProviderPhoto } from "@/lib/auth/provider-photo";
import { Link } from "@/i18n/navigation";
import { ImageTooltip } from "@/components/image-tooltip";
import { AREAS, MAX_AREAS } from "@/lib/areas";
import { completeOnboarding, type OnboardingState } from "./actions";

const initialState: OnboardingState = { status: "idle" };

/*
 * Los campos de cada rol se muestran solo con CSS (`:has(:checked)`), así el formulario
 * funciona igual sin JavaScript. Lo oculto con display:none tampoco lo leen los lectores de pantalla.
 */
export function WelcomeForm({
  locale,
  defaultName,
  providerPhoto,
  presetRole,
  next,
}: {
  locale: string;
  defaultName: string;
  /** La foto de la cuenta de Google o GitHub con la que entró, si hay. */
  providerPhoto: ProviderPhoto | null;
  presetRole: SignUpRole | null;
  next?: string;
}) {
  const t = useTranslations("Welcome");
  const tAreas = useTranslations("Areas");
  const tImages = useTranslations("Images");
  const [state, formAction, pending] = useActionState(completeOnboarding, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);

  const errors = state.status === "error" ? state.fieldErrors : {};
  const values = state.status === "error" ? state.values : {};
  const usePhoto = state.status === "error" ? state.usePhoto : false;
  const formError = state.status === "error" ? state.formError : undefined;
  // Con Google o GitHub ya tenemos el nombre: se precarga, separado en nombre y apellido.
  const suggested = splitFullName(defaultName);

  // Al terminar, el perfil (o el panel) se abre arriba. Next.js solo sube si la página nueva no
  // queda a la vista, y después de un formulario largo a veces la dejaba en el pie. El cleanup de
  // un layout effect corre al desmontar, antes de que se pinte la página nueva.
  useLayoutEffect(
    () => () => {
      if (submitted.current) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    },
    []
  );

  // Después de un error, el foco va al primer campo con problemas (WCAG 3.3.1).
  useEffect(() => {
    if (state.status !== "error") return;
    const invalid = formRef.current?.querySelector<HTMLElement>("[aria-invalid='true'], [data-invalid='true']");
    invalid?.focus();
  }, [state]);

  const field = (name: OnboardingField) => ({
    id: `welcome-${name}`,
    name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": [errors[name] && `welcome-${name}-error`, `welcome-${name}-hint`]
      .filter(Boolean)
      .join(" "),
  });

  const error = (name: OnboardingField) =>
    errors[name] ? (
      <p id={`welcome-${name}-error`} className="text-sm text-destructive">
        {name === "websiteUrl" && (formError === "company_exists" || formError === "company_unclaimed")
          ? t(`errors.${formError}`)
          : t(`errors.${name}`)}
      </p>
    ) : null;

  return (
    <form ref={formRef} action={formAction} onSubmit={() => (submitted.current = true)} noValidate className="group flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      {next && <input type="hidden" name="next" value={next} />}

      {formError === "unknown" && (
        <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
          {t("errors.unknown")}
        </p>
      )}

      {presetRole && (
        <p className="rounded-xl bg-secondary px-4 py-3 text-sm">
          {t("chosen", { role: t(presetRole === "candidate" ? "roleCandidate" : "roleRecruiter") })}{" "}
          <Link href="/sign-up" className="font-medium text-primary underline underline-offset-4">
            {t("change")}
          </Link>
        </p>
      )}

      {/* Con el rol elegido en el registro, la elección queda oculta pero sigue en el formulario. */}
      <fieldset
        hidden={Boolean(presetRole)}
        className="flex flex-col gap-3"
        aria-describedby={errors.role ? "welcome-role-hint welcome-role-error" : "welcome-role-hint"}
      >
        <legend className="mb-3 font-medium">{t("roleLegend")}</legend>
        {(["candidate", "recruiter"] as const).map((role) => (
          <label
            key={role}
            className={cn(
              "flex cursor-pointer gap-3 rounded-xl bg-card p-4 shadow-soft transition-[box-shadow,translate] hover:-translate-y-0.5 hover:shadow-soft-lg",
              "has-checked:ring-2 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
            )}
          >
            <input
              type="radio"
              name="role"
              value={role}
              id={`role-${role}`}
              defaultChecked={(values.role ?? presetRole) === role}
              data-invalid={errors.role ? true : undefined}
              className="mt-1 size-4 shrink-0 accent-primary"
            />
            <span className="flex flex-col gap-1">
              <span className="font-medium">{t(role === "candidate" ? "roleCandidate" : "roleRecruiter")}</span>
              <span className="text-sm text-muted-foreground">
                {t(role === "candidate" ? "roleCandidateHint" : "roleRecruiterHint")}
              </span>
            </span>
          </label>
        ))}
        <p id="welcome-role-hint" className="text-sm text-muted-foreground">
          {t("roleNote")}
        </p>
        {errors.role && (
          <p id="welcome-role-error" className="text-sm text-destructive">
            {t("errors.role")}
          </p>
        )}
      </fieldset>

      {/* Nombre, segundo nombre y apellido: los piden los dos roles, apenas se elige uno. */}
      <div className="hidden flex-col gap-4 group-has-[[name=role]:checked]:flex">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="welcome-firstName">
              {t("firstName")}
            </Label>
            <Input {...field("firstName")} aria-required autoComplete="given-name" maxLength={50} defaultValue={values.firstName ?? suggested.firstName} />
            <span id="welcome-firstName-hint" hidden />
            {error("firstName")}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="welcome-middleName">
              {t("middleName")} <span className="font-normal text-muted-foreground">{t("optional")}</span>
            </Label>
            <Input {...field("middleName")} autoComplete="additional-name" maxLength={50} defaultValue={values.middleName} />
            <span id="welcome-middleName-hint" hidden />
            {error("middleName")}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="welcome-lastName">
            {t("lastName")}
          </Label>
          <Input {...field("lastName")} aria-required autoComplete="family-name" maxLength={50} defaultValue={values.lastName ?? suggested.lastName} />
          <span id="welcome-lastName-hint" hidden />
          {error("lastName")}
        </div>

        {/* La foto del proveedor solo se usa si la elige: no pedimos foto (ver la política de privacidad). */}
        {providerPhoto && (
          <div className="flex items-center gap-4 rounded-xl bg-card p-4 shadow-soft">
            {/* Decorativa: la casilla ya dice de qué foto se trata. */}
            <ImageTooltip label={tImages("providerPhoto", { provider: providerPhoto.provider })}>
              {/* eslint-disable-next-line @next/next/no-img-element -- imagen externa y chica, solo para elegir */}
              <img src={providerPhoto.url} alt="" width={56} height={56} referrerPolicy="no-referrer" className="size-14 shrink-0 rounded-full object-cover" />
            </ImageTooltip>
            <div className="flex flex-1 flex-col gap-1">
              <label className="flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  name="useProviderPhoto"
                  value="1"
                  defaultChecked={usePhoto}
                  aria-describedby="welcome-photo-hint"
                  className="size-4 shrink-0 accent-primary"
                />
                {t("providerPhoto", { provider: providerPhoto.provider })}
              </label>
              <p id="welcome-photo-hint" className="text-sm text-muted-foreground">
                {t("providerPhotoHint")}
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="hidden flex-col gap-4 group-has-[#role-candidate:checked]:flex">
        <div className="flex flex-col gap-2">
          <Label htmlFor="welcome-headline">
            {t("headline")} <span className="font-normal text-muted-foreground">{t("optional")}</span>
          </Label>
          <Input {...field("headline")} maxLength={100} defaultValue={values.headline} />
          <p id="welcome-headline-hint" className="text-sm text-muted-foreground">
            {t("headlineHint")}
          </p>
          {error("headline")}
        </div>
        {/* Área de trabajo: hasta 3 (el tope lo controla el servidor, así funciona sin JavaScript). */}
        <fieldset
          className="flex flex-col gap-2"
          aria-describedby={errors.areas ? "welcome-areas-hint welcome-areas-error" : "welcome-areas-hint"}
        >
          <legend className="mb-1 font-medium">{t("areas")}</legend>
          <p id="welcome-areas-hint" className="-mt-1 text-sm text-muted-foreground">
            {t("areasHint", { max: MAX_AREAS })}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {AREAS.map((area, index) => (
              <label
                key={area}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-card px-3 py-2 text-sm shadow-soft hover:bg-muted has-checked:bg-primary/8 has-checked:ring-2 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
              >
                <input
                  type="checkbox"
                  name="areas"
                  value={area}
                  defaultChecked={(values.areas ?? "").split(",").includes(area)}
                  data-invalid={errors.areas && index === 0 ? true : undefined}
                  className="size-4 shrink-0 accent-primary"
                />
                {tAreas(area)}
              </label>
            ))}
          </div>
          {errors.areas && (
            <p id="welcome-areas-error" className="text-sm text-destructive">
              {t("errors.areas")}
            </p>
          )}
        </fieldset>
      </div>

      <div className="hidden flex-col gap-4 group-has-[#role-recruiter:checked]:flex">
        <div className="flex flex-col gap-2">
          <Label htmlFor="welcome-companyName">
            {t("companyName")}
          </Label>
          <Input {...field("companyName")} aria-required autoComplete="organization" maxLength={80} defaultValue={values.companyName} />
          <span id="welcome-companyName-hint" hidden />
          {error("companyName")}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="welcome-websiteUrl">
            {t("websiteUrl")} <span className="font-normal text-muted-foreground">{t("optional")}</span>
          </Label>
          <Input
            {...field("websiteUrl")}
            type="url"
            inputMode="url"
            autoComplete="url"
            placeholder="acme.com"
            maxLength={200}
            defaultValue={values.websiteUrl}
          />
          <p id="welcome-websiteUrl-hint" className="text-sm text-muted-foreground">
            {t("websiteHint")}
          </p>
          {error("websiteUrl")}
        </div>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? t("submitting") : t("submit")}
      </Button>
    </form>
  );
}
