"use client";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  CONDITION_CRITERIA,
  FEEDBACK_CRITERIA,
  type FeedbackCriterion,
  type FeedbackLanguage,
  type FeedbackMode,
  feedbackMessage,
  MAX_FEEDBACK,
  PROFILE_CRITERIA,
  type Requirement,
  suggestionsFor,
} from "@/lib/applications/feedback";
import type { Area } from "@/lib/areas";

export type FeedbackJob = { title: string; language: FeedbackLanguage; area: string | null; requirements: Requirement[] };

const chip =
  "inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full bg-secondary px-3 py-1.5 text-sm has-checked:bg-primary/10 has-checked:text-primary has-disabled:cursor-not-allowed has-disabled:opacity-55 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring";

/**
 * "¿Qué priorizaron para este puesto?": casillas (requisitos de la oferta, sugerencias del área si tiene
 * pocos, perfil y condiciones), de 1 a 5, y el mensaje que se arma con eso, en el idioma de la oferta.
 * Si la empresa edita el mensaje, tildar no se lo pisa: aparece "Volver a armar el mensaje".
 * Con "cancelled" (búsqueda cancelada) no hay casillas: solo el mensaje.
 */
export function FeedbackFields({
  idPrefix,
  mode,
  job,
  invalid = false,
  many = false,
}: {
  idPrefix: string;
  mode: FeedbackMode;
  job: FeedbackJob;
  invalid?: boolean;
  /** Descartar a varias personas a la vez: el rótulo y las ayudas hablan de «cada persona» y no de «la persona». */
  many?: boolean;
}) {
  const t = useTranslations("Feedback");
  const tAreas = useTranslations("Areas");
  const [skills, setSkills] = useState<string[]>([]);
  const [criteria, setCriteria] = useState<FeedbackCriterion[]>([]);
  const [custom, setCustom] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);

  const suggestions = suggestionsFor(job.area, job.language, job.requirements);
  const skillOrder = [...job.requirements.map((r) => r.name), ...suggestions];
  const total = skills.length + criteria.length;
  const full = total >= MAX_FEEDBACK;
  const asks = mode !== "cancelled";

  const generated = feedbackMessage({
    mode,
    language: job.language,
    jobTitle: job.title,
    // En el orden en que aparecen, no en el que se tildaron.
    skills: skillOrder.filter((name) => skills.includes(name)),
    criteria: FEEDBACK_CRITERIA.filter((key) => criteria.includes(key)),
    requirements: job.requirements,
  });
  const message = custom ?? generated;

  // Sin nada tildado, el navegador no deja enviar (y lo anuncia en la primera casilla).
  useEffect(() => {
    first.current?.setCustomValidity(asks && total === 0 ? t("required") : "");
  }, [asks, total, t]);

  const toggle = <T extends string>(list: T[], value: T, on: boolean) => (on ? [...list, value] : list.filter((v) => v !== value));

  const skillBox = (name: string, label: string, index: number) => {
    const checked = skills.includes(name);
    return (
      <label key={name} className={chip}>
        <input
          ref={index === 0 ? first : undefined}
          type="checkbox"
          name="skills"
          value={name}
          checked={checked}
          disabled={!checked && full}
          onChange={(event) => setSkills((list) => toggle(list, name, event.target.checked))}
          className="size-4 shrink-0 accent-primary"
        />
        {label}
      </label>
    );
  };

  const criterionBox = (key: FeedbackCriterion, index: number) => {
    const checked = criteria.includes(key);
    return (
      <label key={key} className={chip}>
        <input
          ref={index === 0 && skillOrder.length === 0 ? first : undefined}
          type="checkbox"
          name="criteria"
          value={key}
          checked={checked}
          disabled={!checked && full}
          onChange={(event) => setCriteria((list) => toggle(list, key, event.target.checked))}
          className="size-4 shrink-0 accent-primary"
        />
        {t(`criteria.${key}`)}
      </label>
    );
  };

  const group = (id: string, title: string, children: React.ReactNode) => (
    <div role="group" aria-labelledby={`${idPrefix}-${id}`} className="flex flex-col gap-2">
      <p id={`${idPrefix}-${id}`} className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {title}
      </p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      {asks && (
        <fieldset
          aria-describedby={invalid ? `${idPrefix}-fb-hint ${idPrefix}-fb-error` : `${idPrefix}-fb-hint`}
          className="flex flex-col gap-4"
        >
          <legend className="mb-1 font-medium">{t("legend")}</legend>
          <p id={`${idPrefix}-fb-hint`} className="-mt-2 text-sm text-muted-foreground">
            {t(mode === "filled" ? "hintFilled" : many ? "hintBulk" : "hint", { max: MAX_FEEDBACK })}
          </p>
          {job.requirements.length > 0 &&
            group(
              "req",
              t("groups.requirements"),
              job.requirements.map((r, index) => skillBox(r.name, r.years ? t("withYears", { name: r.name, years: r.years }) : r.name, index))
            )}
          {suggestions.length > 0 &&
            group(
              "sug",
              t("groups.suggestions", { area: tAreas(job.area as Area) }),
              suggestions.map((name, index) => skillBox(name, name, job.requirements.length + index))
            )}
          {group(
            "profile",
            t("groups.profile"),
            PROFILE_CRITERIA.map((key, index) => criterionBox(key, index))
          )}
          {group(
            "conditions",
            t("groups.conditions"),
            CONDITION_CRITERIA.map((key) => criterionBox(key, 1))
          )}
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {full ? t("full", { max: MAX_FEEDBACK }) : ""}
          </p>
          {invalid && (
            <p id={`${idPrefix}-fb-error`} className="-mt-3 text-sm text-destructive">
              {t("required")}
            </p>
          )}
        </fieldset>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <Label htmlFor={`${idPrefix}-message`}>{t(mode === "reject" ? (many ? "messageBulk" : "message") : "messageMany")}</Label>
          {custom !== null && custom !== generated && (
            <button
              type="button"
              onClick={() => setCustom(null)}
              className="inline-flex min-h-9 items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline"
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              {t("regenerate")}
            </button>
          )}
        </div>
        <Textarea
          id={`${idPrefix}-message`}
          name="message"
          maxLength={1000}
          value={message}
          onChange={(event) => setCustom(event.target.value)}
          aria-describedby={`${idPrefix}-message-hint`}
          className="min-h-40"
        />
        <p id={`${idPrefix}-message-hint`} className="text-sm text-muted-foreground">
          {t(asks ? (many ? "messageHintBulk" : "messageHint") : "messageHintCancelled")}
        </p>
      </div>
    </div>
  );
}
