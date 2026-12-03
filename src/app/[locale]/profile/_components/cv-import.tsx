"use client";

import { FileText, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Emoji } from "@/components/emoji";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { CvPrefill } from "@/lib/cv-import/normalize";
import { countryName, formatMonth, languageName } from "@/lib/geo";
import { type AddFromCvState, addFromCv, type ReadCvState, readCv } from "../cv-actions";

/**
 * "Completar con mi CV": se sube el PDF, Claude lo lee y:
 * - en el alta (`mode="setup"`), `onRead` completa el formulario (no se guarda hasta "Finalizar");
 * - en el perfil (`mode="profile"`), aparece lo que falta para elegir qué agregar.
 * El aviso de privacidad va siempre a la vista: el CV se envía a Claude y no se guarda.
 */
export function CvImport({ mode, locale, onRead }: { mode: "setup" | "profile"; locale: string; onRead?: (cv: CvPrefill) => void }) {
  const t = useTranslations("CvImport");
  const [state, action] = useActionState<ReadCvState, FormData>(readCv.bind(null, mode), { status: "idle" });
  const [closedAttempt, setClosedAttempt] = useState(0);
  const id = useId();
  const status = useRef<HTMLParagraphElement>(null);
  const applied = useRef(0);

  useEffect(() => {
    if (state.status === "ok" && mode === "setup" && applied.current !== state.attempt) {
      applied.current = state.attempt;
      onRead?.(state.cv);
    }
    if (state.status !== "idle") status.current?.focus();
  }, [state, mode, onRead]);

  const reviewing = mode === "profile" && state.status === "ok" && closedAttempt !== state.attempt;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t(mode === "setup" ? "introSetup" : "introProfile")}</p>
      <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <input type="hidden" name="locale" value={locale} />
        <div className="flex flex-1 flex-col gap-2">
          <label htmlFor={`${id}-file`} className="text-sm font-medium">
            {t("file")}
          </label>
          <input
            id={`${id}-file`}
            name="cv"
            type="file"
            accept="application/pdf,.pdf"
            required
            aria-describedby={`${id}-privacy`}
            className="text-sm file:mr-3 file:h-10 file:cursor-pointer file:rounded-full file:border-0 file:bg-secondary file:px-4 file:text-sm file:font-medium file:text-secondary-foreground hover:file:bg-secondary/80"
          />
        </div>
        <ReadButton />
      </form>
      <p id={`${id}-privacy`} className="text-xs text-muted-foreground">
        {t.rich("privacy", { link: (chunks) => <Link href="/legal/privacy" className="underline underline-offset-4">{chunks}</Link> })}
      </p>
      <p ref={status} tabIndex={-1} role="status" className="text-sm empty:hidden focus:outline-none">
        {state.status === "error" && <span className="text-destructive">{t(`errors.${state.code}`)}</span>}
        {state.status === "ok" && mode === "setup" && (
          <span className="font-medium text-foreground">
            {t("filled")} <Emoji symbol="✨" />
          </span>
        )}
      </p>
      {reviewing && state.status === "ok" && <CvReview key={state.attempt} cv={state.cv} locale={locale} onClose={() => setClosedAttempt(state.attempt)} />}
    </div>
  );
}

function ReadButton() {
  const t = useTranslations("CvImport");
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} aria-busy={pending || undefined}>
      {pending ? <Loader2 aria-hidden="true" className="animate-spin" /> : <FileText aria-hidden="true" />}
      {pending ? t("reading") : t("button")}
    </Button>
  );
}

/** Lo que el CV agrega al perfil, para elegir qué sumar. Lo que no se puede cargar solo queda deshabilitado. */
function CvReview({ cv, locale, onClose }: { cv: CvPrefill; locale: string; onClose: () => void }) {
  const t = useTranslations("CvImport.review");
  const tLevels = useTranslations("Languages.levels");
  const [state, action, pending] = useActionState<AddFromCvState, FormData>(addFromCv, { status: "idle" });
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (state.status === "done") onClose();
  }, [state, onClose]);

  const period = (start: string, end: string, current: boolean) =>
    start ? `${formatMonth(start, locale)} – ${current ? t("present") : end ? formatMonth(end, locale) : "…"}` : null;
  const basics = (Object.entries(cv.basics) as [keyof CvPrefill["basics"], string][]).filter(([, value]) => value);

  type Item = { pick: string; label: string; detail?: string | null; disabledReason?: string };
  const groups: { title: string; items: Item[] }[] = [
    {
      title: t("basics"),
      items: basics.map(([field, value]) => ({ pick: `basics.${field}`, label: t(`fields.${field}`), detail: field === "country" ? countryName(value, locale) : value })),
    },
    {
      title: t("languages"),
      items: cv.languages.map((l) => ({ pick: `languages.${l.code}`, label: languageName(l.code, locale), detail: l.level ? tLevels(l.level) : null })),
    },
    { title: t("skills"), items: cv.skills.map((s) => ({ pick: `skills.${s.id}`, label: s.name })) },
    {
      title: t("experience"),
      items: cv.experience.map((e, i) => ({
        pick: `experience.${i}`,
        label: `${e.title} · ${e.companyName}`,
        detail: period(e.startDate, e.endDate, e.current),
        disabledReason: e.startDate ? undefined : t("noStart"),
      })),
    },
    {
      title: t("education"),
      items: cv.education.map((e, i) => ({
        pick: `education.${i}`,
        label: `${e.degree} · ${e.institution}`,
        detail: period(e.startDate, e.endDate, e.current),
        disabledReason: e.startDate ? undefined : t("noStart"),
      })),
    },
    { title: t("certification"), items: cv.certification.map((c, i) => ({ pick: `certification.${i}`, label: c.name, detail: c.issuer || null })) },
    { title: t("project"), items: cv.project.map((p, i) => ({ pick: `project.${i}`, label: p.title })) },
  ].filter((group) => group.items.length > 0);

  return (
    <form action={action} className="flex flex-col gap-4 rounded-xl bg-muted/50 p-4">
      <input type="hidden" name="payload" value={JSON.stringify(cv)} />
      <h3 ref={heading} tabIndex={-1} className="font-semibold focus:outline-none">
        {t("title")} <Emoji symbol="📄" />
      </h3>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      {groups.map((group) => (
        <fieldset key={group.title} className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{group.title}</legend>
          {group.items.map((item) => (
            <label key={item.pick} className="flex items-start gap-2.5 text-sm has-disabled:opacity-60">
              <input type="checkbox" name="pick" value={item.pick} defaultChecked={!item.disabledReason} disabled={Boolean(item.disabledReason)} className="mt-0.5 size-4 shrink-0 accent-primary" />
              <span className="flex flex-col">
                <span className="font-medium">{item.label}</span>
                {item.detail && <span className="line-clamp-2 text-muted-foreground">{item.detail}</span>}
                {item.disabledReason && <span className="text-muted-foreground">{item.disabledReason}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      ))}
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button type="button" variant="ghost" onClick={onClose}>
          {t("discard")}
        </Button>
        <Button type="submit" disabled={pending} aria-busy={pending || undefined}>
          {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
          {t("add")}
        </Button>
      </div>
      {state.status === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {t("error")}
        </p>
      )}
    </form>
  );
}
