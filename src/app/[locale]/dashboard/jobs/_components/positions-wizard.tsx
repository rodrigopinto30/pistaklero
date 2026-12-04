"use client";

import { ArrowLeft, ArrowRight, Check, Loader2, Pencil, Trash2, Undo2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useActionState, useEffect, useId, useRef, useState } from "react";
import { Emoji } from "@/components/emoji";
import { Button } from "@/components/ui/button";
import type { PostingPrefill } from "@/lib/job-import/normalize";
import type { FieldError } from "@/lib/forms";
import { requirementsFromForm } from "@/lib/validation/job";
import { cn } from "@/lib/utils";
import { checkJobPosition, type CreateJobsState, createJobsFromPositions } from "../import-actions";
import { JobFields } from "./job-form";
import { ReviewList } from "./job-import";

type Item = PostingPrefill & { discarded: boolean };

/** Lo que tiene cargado el paso, con el mismo formato que los valores del formulario de ofertas. */
function valuesFrom(form: HTMLFormElement, previous: Record<string, string>) {
  const data = new FormData(form);
  const values: Record<string, string> = {};
  for (const [key, value] of data.entries()) {
    if (typeof value === "string" && !["requirementName", "requirementYears", "countries"].includes(key)) values[key] = value;
  }
  return {
    ...previous,
    ...values,
    salaryNegotiable: data.get("salaryNegotiable") === "on" ? "on" : "",
    countries: data.getAll("countries").map(String).join(","),
    requirements: JSON.stringify(requirementsFromForm(data)),
  };
}

/**
 * Asistente para una oferta con varias posiciones: una sección por posición (se revisa, se corrige ahí
 * mismo y "Siguiente"; o "Descartar esta posición"), con "Volver" para corregir una anterior, y al final
 * "Confirmar": publicarlas o guardarlas como borradores. Nada se crea hasta ese último paso.
 * Cerrarlo (X, Escape o un clic afuera) pide confirmación, porque se pierde lo generado.
 */
export function PositionsWizard({
  locale,
  positions,
  countries,
  onClose,
}: {
  locale: string;
  positions: PostingPrefill[];
  countries: { code: string; name: string }[];
  onClose: () => void;
}) {
  const t = useTranslations("JobImport.wizard");
  const tJobs = useTranslations("Jobs");
  const tFields = useTranslations("JobImport.fields");
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const exitDialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const stepForm = useRef<HTMLFormElement>(null);
  const leaving = useRef(false);
  const [items, setItems] = useState<Item[]>(() => positions.map((p) => ({ ...p, discarded: false })));
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, FieldError>>({});
  const [checking, setChecking] = useState(false);
  const [created, createAction, creating] = useActionState<CreateJobsState, FormData>(createJobsFromPositions, { status: "idle" });

  const total = items.length;
  const confirming = step === total;
  const current = confirming ? null : items[step];
  const included = items.filter((item) => !item.discarded);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  // Al cambiar de paso: arriba de todo y el foco en el título del paso.
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
    heading.current?.focus();
  }, [step]);

  // Con errores, el foco va al primer campo marcado.
  useEffect(() => {
    if (Object.keys(errors).length > 0) stepForm.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [errors]);

  const stayButton = useRef<HTMLButtonElement>(null);
  const askToLeave = () => {
    if (!exitDialog.current?.open) exitDialog.current?.showModal();
    // Lo seguro primero: el foco en "Seguir revisando".
    stayButton.current?.focus();
  };
  const leave = () => {
    leaving.current = true;
    exitDialog.current?.close();
    dialog.current?.close();
    onClose();
  };

  const saveStep = () => {
    if (!stepForm.current || !current || current.discarded) return items;
    const values = valuesFrom(stepForm.current, current.values);
    const next = items.map((item, index) => (index === step ? { ...item, values } : item));
    setItems(next);
    return next;
  };

  const goTo = (target: number) => {
    saveStep();
    setErrors({});
    setStep(target);
  };

  const next = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const saved = saveStep();
    const item = saved[step];
    if (item && !item.discarded) {
      setChecking(true);
      const result = await checkJobPosition(item.values);
      setChecking(false);
      if (!result.ok) {
        setErrors(result.fieldErrors);
        return;
      }
    }
    setErrors({});
    setStep(step + 1);
  };

  const setDiscarded = (index: number, discarded: boolean) => {
    const saved = index === step ? saveStep() : items;
    setItems(saved.map((item, i) => (i === index ? { ...item, discarded } : item)));
    setErrors({});
    // Descartar desde la sección pasa a la siguiente; volver a incluir se queda para revisarla.
    if (discarded && index === step) setStep(step + 1);
  };

  const summary = (item: Item) =>
    `${tJobs(`seniorityOptions.${item.values.seniority as "junior"}`)} · ${tJobs(`workModeOptions.${item.values.workMode as "remote"}`)}`;

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        // Escape: avisar antes de perder lo generado. (React también pasa por acá los eventos del aviso, que
        // está adentro: esos se ignoran.)
        if (event.target !== dialog.current) return;
        event.preventDefault();
        askToLeave();
      }}
      onClose={(event) => {
        // Si el navegador lo cerró igual (Escape repetido), se vuelve a abrir con el aviso.
        if (event.target === dialog.current && !leaving.current) {
          dialog.current?.showModal();
          askToLeave();
        }
      }}
      onClick={(event) => {
        // Un clic en el fondo (fuera de la caja) también pide confirmación.
        if (event.target === dialog.current) askToLeave();
      }}
      className="m-auto h-[min(100dvh-2rem,56rem)] w-[min(60rem,calc(100%-1rem))] overflow-hidden rounded-2xl bg-background p-0 text-foreground shadow-soft-lg backdrop:bg-black/50"
    >
      <div className="flex h-full flex-col">
        <header className="flex flex-col gap-3 border-b border-border bg-card px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 id={`${id}-title`} className="text-lg font-semibold">
                {t("title", { count: total })} <Emoji symbol="📋" />
              </h2>
              {/* En el celular se omite: ocupa media pantalla y los pasos ya lo explican. */}
              <p className="hidden text-sm text-muted-foreground sm:block">{t("intro")}</p>
            </div>
            <button
              type="button"
              onClick={askToLeave}
              aria-label={t("close")}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          <ol aria-label={t("steps")} className="flex gap-1.5 overflow-x-auto pb-1">
            {[...items.map((item, index) => ({ key: index, label: t("stepPosition", { n: index + 1 }), discarded: item.discarded })), { key: total, label: t("stepConfirm"), discarded: false }].map(
              (s) => (
                <li key={s.key} aria-current={s.key === step ? "step" : undefined}>
                  <span
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium whitespace-nowrap",
                      s.key === step
                        ? "bg-primary text-primary-foreground"
                        : s.discarded
                          ? "bg-muted text-muted-foreground line-through"
                          : s.key < step
                            ? "bg-primary/12 text-primary"
                            : "bg-secondary text-muted-foreground"
                    )}
                  >
                    {s.key < step && !s.discarded && <Check aria-hidden="true" className="size-3.5" />}
                    {s.label}
                    {s.discarded && <span className="sr-only"> ({t("discardedShort")})</span>}
                  </span>
                </li>
              )
            )}
          </ol>
        </header>

        <div ref={body} className="flex-1 overflow-y-auto px-5 py-5">
          {current ? (
            <form key={step} ref={stepForm} id={`${id}-step`} onSubmit={next} noValidate className="flex flex-col gap-6">
              <div className="flex flex-col gap-2">
                <h3 ref={heading} tabIndex={-1} className="text-base font-semibold focus:outline-none">
                  {t("position", { n: step + 1, count: total })}
                  {current.values.title && <span className="font-normal text-muted-foreground"> · {current.values.title}</span>}
                </h3>
                {current.discarded ? (
                  <p className="rounded-xl bg-muted p-4 text-sm">{t("discardedNotice")}</p>
                ) : (
                  current.review.length > 0 && (
                    <div className="rounded-xl bg-warn/10 p-4 text-sm">
                      <ReviewList items={current.review} label={(field) => tFields(field)} />
                    </div>
                  )
                )}
                {Object.keys(errors).length > 0 && (
                  <p role="alert" className="text-sm text-destructive">
                    {t("fix")}
                  </p>
                )}
              </div>
              {!current.discarded && <JobFields prefix={`${id}-p${step}`} v={(name) => current.values[name] ?? ""} errors={errors} countries={countries} />}
            </form>
          ) : (
            <form action={createAction} className="flex flex-col gap-5">
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="payload" value={JSON.stringify(included.map((item) => item.values))} />
              <div className="flex flex-col gap-1">
                <h3 ref={heading} tabIndex={-1} className="text-base font-semibold focus:outline-none">
                  {t("confirmTitle")}
                </h3>
                <p className="text-sm text-muted-foreground">{t("confirmHint")}</p>
              </div>
              {included.length > 0 ? (
                <section aria-labelledby={`${id}-included`} className="flex flex-col gap-2">
                  <h4 id={`${id}-included`} className="text-sm font-medium">
                    {t("included", { count: included.length })}
                  </h4>
                  <ul className="flex flex-col gap-2">
                    {items.map((item, index) =>
                      item.discarded ? null : (
                        <li key={index} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card p-3 shadow-soft">
                          <span className="flex min-w-0 flex-col text-sm">
                            <span className="font-medium">{item.values.title}</span>
                            <span className="text-muted-foreground">{summary(item)}</span>
                          </span>
                          <Button type="button" variant="ghost" size="sm" onClick={() => goTo(index)}>
                            <Pencil aria-hidden="true" />
                            {t("edit")}
                            <span className="sr-only">: {item.values.title}</span>
                          </Button>
                        </li>
                      )
                    )}
                  </ul>
                </section>
              ) : (
                <p className="rounded-xl bg-muted p-4 text-sm">{t("noneLeft")}</p>
              )}
              {included.length < total && (
                <section aria-labelledby={`${id}-discarded`} className="flex flex-col gap-2">
                  <h4 id={`${id}-discarded`} className="text-sm font-medium">
                    {t("discarded", { count: total - included.length })}
                  </h4>
                  <ul className="flex flex-col gap-2">
                    {items.map((item, index) =>
                      item.discarded ? (
                        <li key={index} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/60 p-3">
                          <span className="text-sm text-muted-foreground line-through">{item.values.title}</span>
                          <Button type="button" variant="ghost" size="sm" onClick={() => setDiscarded(index, false)}>
                            <Undo2 aria-hidden="true" />
                            {t("restore")}
                            <span className="sr-only">: {item.values.title}</span>
                          </Button>
                        </li>
                      ) : null
                    )}
                  </ul>
                </section>
              )}
              {created.status === "error" && (
                <p role="alert" className="text-sm text-destructive">
                  {t("failed")}
                </p>
              )}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button type="submit" name="intent" value="draft" variant="outline" disabled={creating || included.length === 0}>
                  {t("saveDrafts")}
                </Button>
                <Button type="submit" name="intent" value="publish" disabled={creating || included.length === 0} aria-busy={creating || undefined}>
                  {creating && <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />}
                  {t("publish", { count: included.length })}
                </Button>
              </div>
            </form>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-5 py-3">
          <div>
            {step > 0 && (
              <Button type="button" variant="ghost" onClick={() => goTo(step - 1)}>
                <ArrowLeft aria-hidden="true" />
                {t("back")}
              </Button>
            )}
          </div>
          {current && (
            <div className="flex flex-wrap gap-2">
              {current.discarded ? (
                <Button type="button" variant="outline" onClick={() => setDiscarded(step, false)}>
                  <Undo2 aria-hidden="true" />
                  {t("restore")}
                </Button>
              ) : (
                <Button type="button" variant="outline" onClick={() => setDiscarded(step, true)} className="text-destructive">
                  <Trash2 aria-hidden="true" />
                  {t("discard")}
                </Button>
              )}
              <Button type="submit" form={`${id}-step`} disabled={checking} aria-busy={checking || undefined}>
                {checking ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
                {checking ? t("checking") : t("next")}
                {!checking && <ArrowRight aria-hidden="true" />}
              </Button>
            </div>
          )}
        </footer>
      </div>

      <dialog
        ref={exitDialog}
        role="alertdialog"
        aria-labelledby={`${id}-exit-title`}
        aria-describedby={`${id}-exit-description`}
        onClick={(event) => event.stopPropagation()}
        className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl bg-card p-6 text-foreground shadow-soft-lg backdrop:bg-black/40"
      >
        <h2 id={`${id}-exit-title`} className="text-lg font-semibold">
          {t("exit.title")}
        </h2>
        <p id={`${id}-exit-description`} className="mt-2 text-sm text-muted-foreground">
          {t("exit.description", { count: total })}
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="destructive" onClick={leave}>
            {t("exit.leave")}
          </Button>
          <Button ref={stayButton} type="button" onClick={() => exitDialog.current?.close()}>
            {t("exit.stay")}
          </Button>
        </div>
      </dialog>
    </dialog>
  );
}
