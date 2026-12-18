"use client";

import { Hourglass, ImageUp, Loader2, Sparkles, Type } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ChangeEvent, type FormEvent, useActionState, useEffect, useId, useRef, useState, startTransition } from "react";
import { Emoji } from "@/components/emoji";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Link } from "@/i18n/navigation";
import { checkPostingFile, type PostingFileCheck, POSTING_MAX_CHARS, POSTING_MIN_CHARS } from "@/lib/job-import/file";
import type { PostingPrefill, ReviewItem } from "@/lib/job-import/normalize";
import type { Option } from "@/lib/search-options";
import { type ReadPostingState, readPosting } from "../import-actions";
import { PositionsWizard } from "./positions-wizard";

/**
 * "Crear desde una imagen o un texto": las dos opciones van primero en "Publicar una oferta".
 * Claude lee la oferta y:
 * - si trae una posición, `onFill` completa el formulario (no se guarda hasta publicar o guardar);
 * - si trae varias, se abre un asistente: una sección por posición para revisarla y corregirla, y al
 *   final se confirma (publicarlas o guardarlas como borradores). Nada se crea antes de confirmar.
 * Cada botón se habilita recién con algo que cumple (un archivo válido o un texto suficiente).
 */
export function JobImport({
  locale,
  countries,
  timezones,
  onFill,
}: {
  locale: string;
  countries: Option[];
  timezones: Option[];
  onFill: (prefill: PostingPrefill) => void;
}) {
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
      <PostingInputs locale={locale} read={readPosting} onResult={handle} />
      {multiple && <PositionsWizard key={multiple.attempt} locale={locale} countries={countries} timezones={timezones} positions={multiple.positions} onClose={() => setMultiple(null)} />}
    </section>
  );
}

type ReadAction = (prev: ReadPostingState, formData: FormData) => Promise<ReadPostingState>;
/**
 * Adónde lleva "Ir al formulario", si se avisa cuántas posiciones se encontraron (cuando no hay asistente
 * en un modal) y si el aviso repite qué revisar (no hace falta si el formulario ya lo muestra).
 */
type Target = { anchor: string; announceMany: boolean; listReview?: boolean };

/**
 * Las dos opciones (imagen o PDF, y texto pegado) con su aviso de privacidad. `read` es la acción que lee
 * la oferta: la de las empresas o la del admin ("Importar una oferta").
 */
export function PostingInputs({
  locale,
  read,
  onResult,
  target = { anchor: "#job-form", announceMany: false },
}: {
  locale: string;
  read: ReadAction;
  onResult: (state: ReadPostingState) => void;
  target?: Target;
}) {
  const t = useTranslations("JobImport");
  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <ImageOption locale={locale} read={read} onResult={onResult} target={target} />
        <TextOption locale={locale} read={read} onResult={onResult} target={target} />
      </div>
      <p className="text-xs text-muted-foreground">
        {t.rich("privacy", { link: (chunks) => <Link href="/legal/privacy" className="underline underline-offset-4">{chunks}</Link> })}
      </p>
    </>
  );
}

/** Lee con la acción del servidor sin vaciar el formulario (si algo falla, lo elegido o pegado queda). */
function usePostingReader(read: ReadAction, onResult: (state: ReadPostingState) => void) {
  const [state, action, pending] = useActionState(read, { status: "idle" });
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

function ImageOption({ locale, read, onResult, target }: { locale: string; read: ReadAction; onResult: (state: ReadPostingState) => void; target: Target }) {
  const t = useTranslations("JobImport");
  const id = useId();
  const { state, pending, submit } = usePostingReader(read, onResult);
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
    <form onSubmit={submit} aria-labelledby={`${id}-title`} className="flex min-w-0 flex-col gap-3 rounded-xl bg-muted/50 p-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="source" value="file" />
      <h3 id={`${id}-title`} className="flex items-center gap-2 text-sm font-semibold">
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
          className="max-w-full text-sm file:mr-3 file:h-10 file:cursor-pointer file:rounded-full file:border-0 file:bg-action file:px-4 file:text-sm file:font-medium file:text-action-foreground hover:file:bg-action-hover"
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
      <ReadStatus state={state} target={target} />
    </form>
  );
}

function TextOption({ locale, read, onResult, target }: { locale: string; read: ReadAction; onResult: (state: ReadPostingState) => void; target: Target }) {
  const t = useTranslations("JobImport");
  const id = useId();
  const { state, pending, submit } = usePostingReader(read, onResult);
  const [length, setLength] = useState(0);
  const short = length > 0 && length < POSTING_MIN_CHARS;

  return (
    <form onSubmit={submit} aria-labelledby={`${id}-title`} className="flex min-w-0 flex-col gap-3 rounded-xl bg-muted/50 p-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="source" value="text" />
      <h3 id={`${id}-title`} className="flex items-center gap-2 text-sm font-semibold">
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
      <ReadStatus state={state} target={target} />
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
function ReadStatus({ state, target }: { state: ReadPostingState; target: Target }) {
  const t = useTranslations("JobImport");
  const tFields = useTranslations("JobImport.fields");
  const status = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status !== "idle") status.current?.focus();
  }, [state]);
  const single = state.status === "ok" && state.positions.length === 1 ? state.positions[0] : null;
  const many = target.announceMany && state.status === "ok" && state.positions.length > 1 ? state.positions.length : 0;

  return (
    <div ref={status} tabIndex={-1} role="status" className="flex flex-col gap-2 text-sm empty:hidden focus:outline-none">
      {state.status === "error" && <p className="text-destructive">{t(`errors.${state.code}`)}</p>}
      {single && (
        <>
          <p className="font-medium">
            {t("filled")} <Emoji symbol="✨" />
          </p>
          {target.listReview !== false && single.review.length > 0 && <ReviewList items={single.review} label={(field) => tFields(field)} />}
          <a href={target.anchor} className="self-start font-medium text-primary underline underline-offset-4">
            {t("goToForm")}
          </a>
        </>
      )}
      {many > 0 && (
        <>
          <p className="font-medium">
            {t("foundMany", { count: many })} <Emoji symbol="✨" />
          </p>
          <a href={target.anchor} className="self-start font-medium text-primary underline underline-offset-4">
            {t("goToPositions")}
          </a>
        </>
      )}
    </div>
  );
}

export function ReviewList({ items, label }: { items: ReviewItem[]; label: (field: ReviewItem["field"]) => string }) {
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
