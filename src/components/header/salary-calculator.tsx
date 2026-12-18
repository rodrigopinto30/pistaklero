"use client";

import { Calculator, Loader2, Pencil, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, type RefObject, startTransition, useActionState, useEffect, useId, useMemo, useRef, useState } from "react";
import { CountryPicker } from "@/components/forms/country-picker";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Link } from "@/i18n/navigation";
import { AREAS } from "@/lib/areas";
import { countryName, countryOptions } from "@/lib/geo";
import { formatMoney } from "@/lib/jobs/format";
import { SENIORITIES } from "@/lib/validation/job";
import { type CalculatorState, calculateSalary } from "./salary-calculator-actions";

/**
 * Calculadora de salario: un ícono en el encabezado que abre una ventana con tres preguntas (área, país si se quiere
 * y experiencia) y muestra cuánto pagan ofertas parecidas de Pistaklero. La puede usar cualquiera, con o sin cuenta.
 * El formulario se arma recién al abrirla (la lista de países no viaja con cada página) y empieza de cero cada vez.
 */
export function SalaryCalculator() {
  const t = useTranslations("SalaryCalculator");
  const dialog = useRef<HTMLDialogElement>(null);
  // Cuántas veces se abrió: cada apertura arma el formulario de nuevo (vacío y con el foco en la primera pregunta).
  const [opened, setOpened] = useState(0);
  const id = useId();
  const close = () => dialog.current?.close();

  return (
    <>
      <Tip label={t("open")} side="bottom">
        <button
          type="button"
          aria-label={t("open")}
          aria-haspopup="dialog"
          onClick={() => {
            setOpened((count) => count + 1);
            if (!dialog.current?.open) dialog.current?.showModal();
          }}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted max-sm:size-10"
        >
          <Calculator aria-hidden="true" className="size-5" />
        </button>
      </Tip>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        // Un clic en el fondo oscuro (que es el propio <dialog>) la cierra; Esc también.
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
        // Anclada arriba (no centrada): al pasar del formulario al resultado no se mueve ni salta.
        className="mx-auto mt-[4dvh] mb-auto max-h-[calc(96dvh-1rem)] w-[min(34rem,calc(100%-2rem))] overflow-y-auto overscroll-contain rounded-2xl bg-card p-0 text-foreground shadow-soft-lg backdrop:bg-black/50"
      >
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary max-sm:hidden">
              <Calculator className="size-5" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 id={`${id}-title`} className="text-lg leading-snug font-semibold">
                {t("title")}
              </h2>
              <p className="text-sm text-muted-foreground">{t("intro")}</p>
            </div>
            <button type="button" onClick={close} aria-label={t("close")} className="-mt-1 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          {opened > 0 && <CalculatorForm key={opened} onNavigate={close} />}
        </div>
      </dialog>
    </>
  );
}

function CalculatorForm({ onNavigate }: { onNavigate: () => void }) {
  const t = useTranslations("SalaryCalculator");
  const tAreas = useTranslations("Areas");
  const tJobs = useTranslations("Jobs");
  const locale = useLocale();
  const id = useId();
  const [state, action, pending] = useActionState<CalculatorState, FormData>(calculateSalary, { status: "idle" });
  const [missing, setMissing] = useState<{ area?: boolean; seniority?: boolean }>({});
  // "Cambiar respuestas" vuelve al formulario (con lo que se había elegido). Se acuerda de qué resultado dejó atrás:
  // cuando llega otro, se muestra ese y no el viejo.
  const [editingFrom, setEditingFrom] = useState<CalculatorState | null>(null);
  const countries = useMemo(() => countryOptions(locale), [locale]);
  const areaField = useRef<HTMLSelectElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);

  const answered = (state.status === "result" || state.status === "empty") && editingFrom !== state;

  // Con el resultado a la vista el foco va a su título (el formulario quedó oculto): los lectores de pantalla lo leen.
  useEffect(() => {
    if (answered) resultHeading.current?.focus();
  }, [answered, state]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const next = { area: !data.get("area"), seniority: !data.get("seniority") };
    setMissing(next);
    if (next.area) return areaField.current?.focus();
    if (next.seniority) return form.querySelector<HTMLInputElement>('input[name="seniority"]')?.focus();
    startTransition(() => action(data));
  }

  function editAnswers() {
    setEditingFrom(state);
    // Apenas vuelve a verse el formulario.
    requestAnimationFrame(() => areaField.current?.focus());
  }

  return (
    <>
      <form onSubmit={submit} noValidate hidden={answered} className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-area`} className="text-sm font-medium">
            {t("area")}
          </label>
          <NativeSelect
            ref={areaField}
            id={`${id}-area`}
            name="area"
            defaultValue=""
            autoFocus
            aria-invalid={missing.area || undefined}
            aria-describedby={missing.area ? `${id}-area-error` : undefined}
            onChange={() => setMissing((current) => ({ ...current, area: false }))}
          >
            <option value="">{t("areaPlaceholder")}</option>
            {AREAS.map((area) => (
              <option key={area} value={area}>
                {tAreas(area)}
              </option>
            ))}
          </NativeSelect>
          {missing.area && (
            <p id={`${id}-area-error`} className="text-sm text-destructive">
              {t("errors.area")}
            </p>
          )}
        </div>

        {/* El país va antes que la experiencia: su lista se abre hacia abajo y tiene lugar para hacerlo sin quedar cortada. */}
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-country`} className="text-sm font-medium">
            {t("country")} <span className="font-normal text-muted-foreground">{t("optional")}</span>
          </label>
          <CountryPicker id={`${id}-country`} name="country" options={countries} emptyLabel={t("anyCountry")} />
        </div>

        <fieldset className="flex min-w-0 flex-col gap-2" aria-describedby={missing.seniority ? `${id}-seniority-error` : undefined}>
          <legend className="mb-2 text-sm font-medium">{t("experience")}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {SENIORITIES.map((level) => (
              <label
                key={level}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-input bg-field px-3 py-2 transition-colors hover:bg-muted has-[:checked]:border-primary has-[:checked]:bg-primary/8 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
              >
                <input
                  type="radio"
                  name="seniority"
                  value={level}
                  onChange={() => setMissing((current) => ({ ...current, seniority: false }))}
                  className="size-4 shrink-0 accent-primary"
                />
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  <span className="text-sm font-medium">{tJobs(`seniorityOptions.${level}`)}</span>
                  <span className="text-sm text-muted-foreground">{t(`levels.${level}`)}</span>
                </span>
              </label>
            ))}
          </div>
          {missing.seniority && (
            <p id={`${id}-seniority-error`} className="text-sm text-destructive">
              {t("errors.seniority")}
            </p>
          )}
        </fieldset>

        <Button type="submit" size="lg" disabled={pending} className="self-stretch sm:self-start">
          {pending ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <Calculator aria-hidden="true" />}
          {pending ? t("calculating") : t("calculate")}
        </Button>
      </form>

      {answered && (state.status === "result" || state.status === "empty") && (
        <div className="flex flex-col gap-3">
          <Outcome state={state} locale={locale} onNavigate={onNavigate} heading={resultHeading} />
          <Button type="button" variant="outline" size="lg" onClick={editAnswers} className="self-stretch sm:self-start">
            <Pencil aria-hidden="true" />
            {t("change")}
          </Button>
        </div>
      )}
      {!answered && (state.status === "error" || state.status === "invalid") && (
        <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">
          {t("failed")}
        </p>
      )}
    </>
  );
}

/** Lo que pagan ofertas parecidas, o por qué todavía no se puede decir. */
function Outcome({
  state,
  locale,
  onNavigate,
  heading,
}: {
  state: Extract<CalculatorState, { status: "result" | "empty" }>;
  locale: string;
  onNavigate: () => void;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const t = useTranslations("SalaryCalculator");
  const tJobs = useTranslations("Jobs");
  const tAreas = useTranslations("Areas");
  const country = state.country ? (countryName(state.country, locale) ?? state.country) : t("anyCountry");
  const seniority = tJobs(`seniorityOptions.${state.seniority}` as never);
  // Lo que se eligió, para que el número no quede suelto.
  const recap = [tAreas(state.area as never), seniority, country].join(" · ");
  const jobsLink = (
    <Link
      href={{ pathname: "/", query: { seniority: state.seniority, ...(state.country ? { country: state.country } : {}) } }}
      onClick={onNavigate}
      className="self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      {t("seeJobs", { seniority })}
    </Link>
  );

  if (state.status === "empty") {
    return (
      <section className="flex flex-col gap-2 rounded-2xl bg-muted p-4">
        <div className="flex flex-col gap-0.5">
          <h3 ref={heading} tabIndex={-1} className="font-semibold outline-none">
            {t("empty.title")}
          </h3>
          <p className="text-xs text-muted-foreground">{recap}</p>
        </div>
        <p className="text-sm text-muted-foreground">{t("empty.text")}</p>
        {jobsLink}
      </section>
    );
  }

  const { reference } = state;
  const money = (value: number) => formatMoney(value, reference.currency, locale);
  const headline = reference.low === reference.high ? t("result.around", { median: money(reference.median) }) : t("result.range", { low: money(reference.low), high: money(reference.high) });
  const widened = state.country && reference.scope === "any" ? ` ${t("result.widened", { country })}` : "";
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-primary/8 p-4">
      <div className="flex flex-col gap-0.5">
        <h3 ref={heading} tabIndex={-1} className="text-sm font-semibold outline-none">
          {t("result.title")}
        </h3>
        <p className="text-xs text-muted-foreground">{recap}</p>
      </div>
      <div className="flex flex-col gap-0.5">
        <p className="text-2xl leading-tight font-semibold text-primary">{headline}</p>
        <p className="text-sm text-muted-foreground">{t("result.details", { period: tJobs(`periodShort.${reference.period}`), basis: t(`result.basis.${reference.basis}`) })}</p>
      </div>
      <p className="text-sm">{t("result.advice", { median: money(reference.median) })}</p>
      <p className="text-xs text-muted-foreground">
        {t("result.note", { count: reference.sample })}
        {widened}
      </p>
      {jobsLink}
    </section>
  );
}
