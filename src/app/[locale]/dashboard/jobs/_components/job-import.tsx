"use client";

import { FileText, Hourglass, ImageUp, Loader2, Sparkles, Type } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ChangeEvent, type FormEvent, useActionState, useEffect, useId, useRef, useState, startTransition } from "react";
import { Emoji } from "@/components/emoji";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Link } from "@/i18n/navigation";
import { checkPostingFile, type PostingFileCheck, POSTING_MAX_CHARS, POSTING_MIN_CHARS } from "@/lib/job-import/file";
import type { PostingPrefill, ReviewItem } from "@/lib/job-import/normalize";
import { type CreateDraftsState, createJobDrafts, type ReadPostingState, readPosting } from "../import-actions";

/**
 * "Crear desde una imagen o un texto": las dos opciones van primero en "Publicar una oferta".
 * Claude lee la oferta y:
 * - si trae una posición, `onFill` completa el formulario (no se guarda hasta publicar o guardar);
 * - si trae varias, la empresa elige cuáles crear como borradores (ninguna se publica sola).
 * Cada botón se habilita recién con algo que cumple (un archivo válido o un texto suficiente).
 */
export function JobImport({ locale, onFill }: { locale: string; onFill: (prefill: PostingPrefill) => void }) {
  const t = useTranslations("JobImport");
  const [multiple, setMultiple] = useState<{ attempt: number; positions: PostingPrefill[] } | null>(null);

  const handle = (state: ReadPostingState) => {
    if (state.status !== "ok") return;
    if (state.positions.length === 1) {
      setMultiple(null);
      onFill(state.positions[0]);
    } else {
      setMultiple({ attempt: state.attempt, positions: state.positions });
    }
  };

  return (
    <section aria-labelledby="job-import-title" className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-soft">
      <h2 id="job-import-title" className="flex items-center gap-2 font-semibold">
        <Sparkles aria-hidden="true" className="size-4 text-primary" />
        {t("title")}
      </h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <ImageOption locale={locale} onResult={handle} />
        <TextOption locale={locale} onResult={handle} />
      </div>
      <p className="text-xs text-muted-foreground">
        {t.rich("privacy", { link: (chunks) => <Link href="/legal/privacy" className="underline underline-offset-4">{chunks}</Link> })}
      </p>
      {multiple && <DraftsReview key={multiple.attempt} locale={locale} positions={multiple.positions} onClose={() => setMultiple(null)} />}
    </section>
  );
}

/** Lee con la acción del servidor sin vaciar el formulario (si algo falla, lo elegido o pegado queda). */
function usePostingReader(onResult: (state: ReadPostingState) => void) {
  const [state, action, pending] = useActionState(readPosting, { status: "idle" });
  const handled = useRef(0);
  useEffect(() => {
    if (state.status !== "idle" && handled.current !== state.attempt) {
      handled.current = state.attempt;
      onResult(state);
    }
  }, [state, onResult]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  };
  return { state, pending, submit };
}

function ImageOption({ locale, onResult }: { locale: string; onResult: (state: ReadPostingState) => void }) {
  const t = useTranslations("JobImport");
  const id = useId();
  const { state, pending, submit } = usePostingReader(onResult);
  const [file, setFile] = useState<"none" | "checking" | PostingFileCheck["status"]>("none");
  const choice = useRef(0);

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.currentTarget.files?.[0];
    const current = ++choice.current;
    if (!chosen) return setFile("none");
    setFile("checking");
    const result = await checkPostingFile(chosen);
    // Si eligió otro mientras se revisaba, vale el último.
    if (choice.current === current) setFile(result.status);
  };
  const problem = file === "bad_type" || file === "too_large" || file === "too_many_pages" ? file : null;

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-col gap-3 rounded-xl bg-muted/50 p-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="source" value="file" />
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <ImageUp aria-hidden="true" className="size-4 text-primary" />
        {t("image.title")}
      </h3>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-file`} className="text-sm font-medium">
          {t("image.file")}
        </label>
        <input
          id={`${id}-file`}
          name="posting"
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
          required
          onChange={choose}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${id}-problem ${id}-hint` : `${id}-hint`}
          className="max-w-full text-sm file:mr-3 file:h-10 file:cursor-pointer file:rounded-full file:border-0 file:bg-secondary file:px-4 file:text-sm file:font-medium file:text-secondary-foreground hover:file:bg-secondary/80"
        />
        {problem && (
          <p id={`${id}-problem`} className="text-sm text-destructive">
            {t(`errors.${problem}`)}
          </p>
        )}
      </div>
      <GenerateButton ready={file === "ok"} pending={pending} checking={file === "checking"} />
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        {t("image.hint")}
      </p>
      <ReadStatus state={state} />
    </form>
  );
}

function TextOption({ locale, onResult }: { locale: string; onResult: (state: ReadPostingState) => void }) {
  const t = useTranslations("JobImport");
  const id = useId();
  const { state, pending, submit } = usePostingReader(onResult);
  const [length, setLength] = useState(0);
  const short = length > 0 && length < POSTING_MIN_CHARS;

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-col gap-3 rounded-xl bg-muted/50 p-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="source" value="text" />
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Type aria-hidden="true" className="size-4 text-primary" />
        {t("text.title")}
      </h3>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-text`} className="text-sm font-medium">
          {t("text.label")}
        </label>
        <Textarea
          id={`${id}-text`}
          name="text"
          required
          minLength={POSTING_MIN_CHARS}
          maxLength={POSTING_MAX_CHARS}
          onChange={(event) => setLength(event.currentTarget.value.trim().length)}
          aria-describedby={short ? `${id}-short ${id}-hint` : `${id}-hint`}
          className="min-h-28 bg-card"
        />
        {short && (
          <p id={`${id}-short`} className="text-sm text-muted-foreground">
            {t("text.tooShort", { min: POSTING_MIN_CHARS })}
          </p>
        )}
      </div>
      <GenerateButton ready={length >= POSTING_MIN_CHARS} pending={pending} checking={false} />
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        {t("text.hint")}
      </p>
      <ReadStatus state={state} />
    </form>
  );
}

function GenerateButton({ ready, pending, checking }: { ready: boolean; pending: boolean; checking: boolean }) {
  const t = useTranslations("JobImport");
  return (
    <Button type="submit" disabled={!ready || pending} aria-busy={pending || checking || undefined} className="self-start">
      {pending ? (
        // Reloj de arena que da vueltas mientras se analiza (quieto si se pidió reducir el movimiento).
        <Hourglass aria-hidden="true" className="motion-safe:animate-[spin_2s_ease-in-out_infinite]" />
      ) : checking ? (
        <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
      ) : (
        <Sparkles aria-hidden="true" />
      )}
      {pending ? t("reading") : checking ? t("checking") : t("button")}
    </Button>
  );
}

/** El resultado de la lectura, anunciado y con el foco: el error, o qué revisar en el formulario. */
function ReadStatus({ state }: { state: ReadPostingState }) {
  const t = useTranslations("JobImport");
  const tFields = useTranslations("JobImport.fields");
  const status = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status !== "idle") status.current?.focus();
  }, [state]);
  const single = state.status === "ok" && state.positions.length === 1 ? state.positions[0] : null;

  return (
    <div ref={status} tabIndex={-1} role="status" className="flex flex-col gap-2 text-sm empty:hidden focus:outline-none">
      {state.status === "error" && <p className="text-destructive">{t(`errors.${state.code}`)}</p>}
      {single && (
        <>
          <p className="font-medium">
            {t("filled")} <Emoji symbol="✨" />
          </p>
          {single.review.length > 0 && <ReviewList items={single.review} label={(field) => tFields(field)} />}
          <a href="#job-form" className="self-start font-medium text-primary underline underline-offset-4">
            {t("goToForm")}
          </a>
        </>
      )}
    </div>
  );
}

function ReviewList({ items, label }: { items: ReviewItem[]; label: (field: ReviewItem["field"]) => string }) {
  const t = useTranslations("JobImport");
  return (
    <div className="flex flex-col gap-1">
      <p>{t("reviewIntro")}</p>
      <ul className="list-disc pl-5">
        {items.map((item) => (
          <li key={item.field}>
            <span className="font-medium">{label(item.field)}</span>: {t(`reasons.${item.reason}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Varias posiciones: se eligen cuáles crear. Quedan como borradores, sin publicar. */
function DraftsReview({ locale, positions, onClose }: { locale: string; positions: PostingPrefill[]; onClose: () => void }) {
  const t = useTranslations("JobImport.drafts");
  const tJobs = useTranslations("Jobs");
  const [state, action, pending] = useActionState<CreateDraftsState, FormData>(createJobDrafts, { status: "idle" });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <form action={action} className="flex flex-col gap-4 rounded-xl bg-muted/50 p-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="payload" value={JSON.stringify(positions.map((p) => p.values))} />
      <h3 ref={heading} tabIndex={-1} className="font-semibold focus:outline-none">
        {t("title", { count: positions.length })} <Emoji symbol="📋" />
      </h3>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t("legend")}</legend>
        {positions.map((position, index) => (
          <label key={index} className="flex items-start gap-2.5 rounded-lg bg-card p-3 text-sm">
            <input type="checkbox" name="pick" value={index} defaultChecked className="mt-0.5 size-4 shrink-0 accent-primary" />
            <span className="flex min-w-0 flex-col">
              <span className="font-medium">{position.values.title}</span>
              <span className="text-muted-foreground">
                {tJobs(`seniorityOptions.${position.values.seniority as "junior"}`)} · {tJobs(`workModeOptions.${position.values.workMode as "remote"}`)}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button type="button" variant="ghost" onClick={onClose}>
          {t("discard")}
        </Button>
        <Button type="submit" disabled={pending} aria-busy={pending || undefined}>
          {pending ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <FileText aria-hidden="true" />}
          {t("create")}
        </Button>
      </div>
      {state.status === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {t(state.code)}
        </p>
      )}
    </form>
  );
}
