"use client";

import { ArrowLeft, ArrowRight, Check, Clock, Loader2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Emoji } from "@/components/emoji";
import { notify } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { dismissSurvey, saveSurvey, snoozeSurvey } from "@/lib/surveys/actions";
import { type Answers, isAnswered, type Question, type Range, SURVEYS, type SurveyAudience } from "@/lib/surveys/questions";
import { cn } from "@/lib/utils";
import { YearsRange } from "./years-range";

export type SurveyCloseReason = "saved" | "later" | "dismissed";

/** Si ya hay un cuestionario abierto (el del perfil y el automático no se abren a la vez). */
let openDialogs = 0;
export const isSurveyOpen = () => openDialogs > 0;

const chip =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-card px-3 py-2 text-sm shadow-soft transition-[box-shadow,background-color] " +
  "hover:bg-muted has-checked:bg-primary/8 has-checked:ring-2 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring " +
  "has-disabled:cursor-not-allowed has-disabled:opacity-55 has-disabled:hover:bg-card";

/**
 * El cuestionario en un modal por secciones (como el de varias posiciones): "Atrás", "Siguiente" y al
 * final "Enviar". Se cierra de tres maneras, cada una con su efecto:
 * - "Completar más tarde": vuelve a aparecer en 2 días (hasta 3 veces).
 * - ✕, Esc o un clic afuera: no aparece más solo (se puede completar desde el perfil).
 * - Enviar: queda respondido. Es una encuesta: se responde una sola vez y no se cambia después.
 */
export function SurveyDialog({
  audience,
  onClose,
}: {
  audience: SurveyAudience;
  onClose: (reason: SurveyCloseReason) => void;
}) {
  const t = useTranslations("Surveys");
  const tAudience = useTranslations(`Surveys.${audience}`);
  // Las claves salen de la configuración de las preguntas (src/lib/surveys/questions.ts).
  const tq = tAudience as unknown as (key: string, values?: Record<string, string | number>) => string;
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reason = useRef<SurveyCloseReason>("dismissed");
  const sections = SURVEYS[audience];
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [missing, setMissing] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<false | "already" | "failed">(false);
  const section = sections[step];
  const last = step === sections.length - 1;

  useEffect(() => {
    openDialogs += 1;
    dialog.current?.showModal();
    return () => {
      openDialogs -= 1;
    };
  }, []);

  // Al cambiar de sección: arriba de todo y el foco en su título.
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
    if (step > 0) heading.current?.focus();
  }, [step]);

  // Si falta responder algo, el foco va a la primera pregunta sin responder.
  useEffect(() => {
    if (missing.length === 0) return;
    body.current?.querySelector<HTMLElement>(`[data-question="${missing[0]}"] input:not(:disabled)`)?.focus();
  }, [missing]);

  const close = (why: SurveyCloseReason) => {
    reason.current = why;
    dialog.current?.close();
  };

  const set = (questionId: string, value: Answers[string]) => {
    setAnswers((current) => ({ ...current, [questionId]: value }));
    setMissing((current) => current.filter((m) => m !== questionId));
  };

  const unanswered = () => section.questions.filter((q) => !isAnswered(q, answers[q.id])).map((q) => q.id);

  const next = async () => {
    const pending = unanswered();
    setMissing(pending);
    if (pending.length > 0) return;
    if (!last) {
      setStep(step + 1);
      return;
    }
    setSaving(true);
    setFailed(false);
    const result = await saveSurvey(audience, answers);
    setSaving(false);
    if (!result.ok) {
      setFailed(result.error === "already" ? "already" : "failed");
      return;
    }
    notify(t("thanks"), "success");
    close("saved");
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={step === 0 ? `${id}-intro` : undefined}
      onClose={(event) => {
        if (event.target !== dialog.current) return;
        const why = reason.current;
        // Sin responder: "Más tarde" lo pospone y cerrarlo lo apaga.
        if (why === "later") void snoozeSurvey();
        if (why === "dismissed") void dismissSurvey();
        onClose(why);
      }}
      onClick={(event) => {
        if (event.target === dialog.current) close("dismissed");
      }}
      className="m-auto h-[min(100dvh-2rem,48rem)] w-[min(44rem,calc(100%-1rem))] overflow-hidden rounded-2xl bg-background p-0 text-foreground shadow-soft-lg backdrop:bg-black/50"
    >
      <div className="flex h-full flex-col">
        <header className="flex flex-col gap-3 border-b border-border bg-card px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <h2 id={`${id}-title`} className="text-lg font-semibold">
              {tq("title")} <Emoji symbol={audience === "candidate" ? "💬" : "🤝"} />
            </h2>
            <button
              type="button"
              onClick={() => close("dismissed")}
              aria-label={t("close")}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          <ol aria-label={t("steps")} className="flex gap-1.5 overflow-x-auto pb-1">
            {sections.map((s, index) => (
              <li key={s.id} aria-current={index === step ? "step" : undefined}>
                <span
                  className={cn(
                    "inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium whitespace-nowrap",
                    index === step ? "bg-primary text-primary-foreground" : index < step ? "bg-primary/12 text-primary" : "bg-secondary text-muted-foreground"
                  )}
                >
                  {index < step && <Check aria-hidden="true" className="size-3.5" />}
                  {tq(`sections.${s.id}`)}
                </span>
              </li>
            ))}
          </ol>
        </header>

        <div ref={body} className="flex-1 overflow-y-auto px-5 py-5">
          <div className="flex flex-col gap-6">
            {step === 0 ? (
              <div id={`${id}-intro`} className="flex flex-col gap-2 rounded-xl bg-primary/8 p-4 text-sm">
                <p>{tq("intro")}</p>
                <p className="text-muted-foreground">{t("anonymous")}</p>
              </div>
            ) : (
              <h3 ref={heading} tabIndex={-1} className="text-base font-semibold focus:outline-none">
                {tq(`sections.${section.id}`)}
              </h3>
            )}
            {section.questions.map((q) => (
              <QuestionField
                key={q.id}
                idPrefix={`${id}-${q.id}`}
                question={q}
                label={tq(`questions.${q.id}.label`)}
                option={(key) => tq(`questions.${q.id}.options.${key}`)}
                value={answers[q.id]}
                invalid={missing.includes(q.id)}
                onChange={(value) => set(q.id, value)}
              />
            ))}
            {failed && (
              <p role="alert" className="text-sm text-destructive">
                {t(failed === "already" ? "alreadyAnswered" : "failed")}
              </p>
            )}
          </div>
        </div>

        <footer className="flex flex-col gap-2 border-t border-border bg-card px-5 py-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              {step > 0 && (
                <Button type="button" variant="ghost" onClick={() => setStep(step - 1)}>
                  <ArrowLeft aria-hidden="true" />
                  {t("back")}
                </Button>
              )}
            </div>
            <Button type="button" onClick={next} disabled={saving} aria-busy={saving || undefined} aria-describedby={last ? `${id}-once` : undefined}>
              {saving && <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />}
              {last ? t("send") : t("next")}
              {!last && <ArrowRight aria-hidden="true" />}
            </Button>
          </div>
          {last && (
            <p id={`${id}-once`} className="text-xs text-muted-foreground sm:text-right">
              {t("onceNote")}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Button type="button" variant="outline" size="sm" onClick={() => close("later")}>
              <Clock aria-hidden="true" />
              {t("later")}
            </Button>
            <p className="min-w-48 flex-1 text-xs text-muted-foreground">{t(audience === "candidate" ? "closeNote" : "closeNoteCompany")}</p>
          </div>
        </footer>
      </div>
    </dialog>
  );
}

function QuestionField({
  idPrefix,
  question,
  label,
  option,
  value,
  invalid,
  onChange,
}: {
  idPrefix: string;
  question: Question;
  label: string;
  option: (key: string) => string;
  value: Answers[string] | undefined;
  invalid: boolean;
  onChange: (value: Answers[string]) => void;
}) {
  const t = useTranslations("Surveys");
  const hintId = `${idPrefix}-hint`;
  const errorId = `${idPrefix}-error`;
  const describedBy = [hintId, invalid && errorId].filter(Boolean).join(" ");
  const hint =
    question.type === "range" ? t("hints.range") : question.type === "single" ? t("hints.single") : question.max ? t("hints.upTo", { max: question.max }) : t("hints.many");
  const error = question.type === "range" ? t("errors.range") : question.type === "single" ? t("errors.single") : t("errors.multi");

  return (
    <fieldset data-question={question.id} aria-describedby={describedBy} className="flex flex-col gap-3">
      <legend className="mb-1 font-medium">{label}</legend>
      <p id={hintId} className="-mt-2 text-sm text-muted-foreground">
        {hint}
      </p>
      {question.type === "range" ? (
        <YearsRange id={idPrefix} value={value as Range | undefined} onChange={onChange} invalid={invalid} describedBy={describedBy} />
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {question.options.map((key) => {
            if (question.type === "single") {
              return (
                <label key={key} className={chip}>
                  <input
                    type="radio"
                    name={idPrefix}
                    value={key}
                    checked={value === key}
                    onChange={() => onChange(key)}
                    className="size-4 shrink-0 accent-primary"
                  />
                  {option(key)}
                </label>
              );
            }
            const list = (value as string[] | undefined) ?? [];
            const checked = list.includes(key);
            const full = question.max !== undefined && list.length >= question.max;
            return (
              <label key={key} className={chip}>
                <input
                  type="checkbox"
                  name={idPrefix}
                  value={key}
                  checked={checked}
                  disabled={!checked && full}
                  onChange={(event) => {
                    if (!event.target.checked) return onChange(list.filter((k) => k !== key));
                    // "Nada formal" va sola: elegirla quita las demás, y elegir otra la quita.
                    if (question.exclusive === key) return onChange([key]);
                    onChange([...list.filter((k) => k !== question.exclusive), key]);
                  }}
                  aria-invalid={invalid || undefined}
                  className="size-4 shrink-0 accent-primary"
                />
                {option(key)}
              </label>
            );
          })}
        </div>
      )}
      {invalid && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
