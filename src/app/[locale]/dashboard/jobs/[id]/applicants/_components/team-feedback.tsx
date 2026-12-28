"use client";

import { ChevronDown, NotebookPen, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type FormEvent, useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { DialogCloseButton, ModalDialog } from "@/components/calendar/modal-dialog";
import { ConfirmButton } from "@/components/confirm-button";
import { Field } from "@/components/forms/field";
import { Skeleton } from "@/components/page-skeleton";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { type Rating, type RatingDraft, RATING_LEVELS, MAX_CRITERIA, NOTE_MAX_LENGTH, levelSummary, isRating, scoresKey, teamDetailSchema, type TeamDetail, type TeamResult } from "@/lib/applicants/team-feedback";
import type { FieldError, FormErrorCode } from "@/lib/forms";
import { addTeamNote, deleteTeamNote, removeTeamEvaluation, saveTeamEvaluation } from "../team-actions";

/** Lo que muestra la tarjeta: cuántas notas hay, cuántas personas eligieron cada nivel y qué eligió quien mira. */
export type TeamSummary = { notes: number; counts: number[]; mine: number | null };

const summaryOf = (detail: TeamDetail): TeamSummary => ({
  notes: detail.notes.length,
  counts: RATING_LEVELS.map((level) => detail.evaluations.filter((e) => e.rating === level).length),
  mine: detail.evaluations.find((e) => e.mine)?.rating ?? null,
});

type Load = { status: "loading" } | { status: "failed" } | { status: "gone" } | { status: "ok"; detail: TeamDetail };

/** El detalle sale de una ruta propia (sin caché): la base decide si esta cuenta puede verlo. */
async function loadDetail(applicationId: string): Promise<Load> {
  try {
    const response = await fetch(`/api/applications/${applicationId}/team`, { cache: "no-store" });
    if (response.status === 404) return { status: "gone" };
    if (!response.ok) return { status: "failed" };
    const parsed = teamDetailSchema.safeParse(await response.json());
    return parsed.success ? { status: "ok", detail: parsed.data } : { status: "failed" };
  } catch {
    return { status: "failed" };
  }
}

/**
 * El botón «Calificar y notas» de cada tarjeta, el resumen de calificaciones y la ventana donde el equipo deja notas y
 * califica. La ventana no recarga la página: la tarjeta no se mueve y lo que se escribió o se eligió sin guardar (la nota y
 * la calificación) se conserva al cerrar.
 */
export function TeamFeedback({
  applicationId,
  candidateName,
  requirements,
  initial,
}: {
  applicationId: string;
  candidateName: string;
  requirements: string[];
  initial: TeamSummary;
}) {
  const t = useTranslations("Applicants.team");
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState(initial);
  const [draft, setDraft] = useState("");
  // `null` hasta que se toca algo: mientras tanto, la calificación se muestra tal como está guardada.
  const [ratingDraft, setRatingDraft] = useState<RatingDraft | null>(null);
  const id = useId();
  const items = levelSummary(summary.counts);

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <NotebookPen aria-hidden="true" />
        {t("button")}
        {summary.notes > 0 && (
          <span aria-hidden="true" className="ml-0.5 rounded-full bg-primary/10 px-1.5 text-xs text-primary tabular-nums">
            {summary.notes}
          </span>
        )}
        <span className="sr-only">
          {" "}
          {t("about", { name: candidateName })}
          {summary.notes > 0 && `, ${t("count", { count: summary.notes })}`}
        </span>
      </Button>
      {items.length > 0 && (
        <ul aria-label={t("summaryLabel")} className="order-last flex w-full flex-wrap gap-1.5">
          {items.map(({ level, count }) => (
            <li key={level} className="rounded-full bg-muted px-2.5 py-1 text-xs text-foreground">
              {t("summaryItem", { name: t(`levels.l${level}`), level, count })}
            </li>
          ))}
        </ul>
      )}
      <ModalDialog open={open} onClose={() => setOpen(false)} labelledBy={`${id}-title`}>
        {open && (
          <TeamDialog
            applicationId={applicationId}
            candidateName={candidateName}
            requirements={requirements}
            titleId={`${id}-title`}
            draft={draft}
            onDraft={setDraft}
            ratingDraft={ratingDraft}
            onRatingDraft={setRatingDraft}
            onSummary={setSummary}
            onClose={() => setOpen(false)}
          />
        )}
      </ModalDialog>
    </>
  );
}

function TeamDialog({
  applicationId,
  candidateName,
  requirements,
  titleId,
  draft,
  onDraft,
  ratingDraft,
  onRatingDraft,
  onSummary,
  onClose,
}: {
  applicationId: string;
  candidateName: string;
  requirements: string[];
  titleId: string;
  draft: string;
  onDraft: (value: string) => void;
  ratingDraft: RatingDraft | null;
  onRatingDraft: (value: RatingDraft | null) => void;
  onSummary: (summary: TeamSummary) => void;
  onClose: () => void;
}) {
  const t = useTranslations("Applicants.team");
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [notice, setNotice] = useState("");
  // Solo vale la respuesta del último pedido (si se pidió dos veces seguidas, la vieja no pisa a la nueva).
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++latest.current;
    const result = await loadDetail(applicationId);
    if (request !== latest.current) return;
    setLoad(result);
    if (result.status === "ok") onSummary(summaryOf(result.detail));
  }, [applicationId, onSummary]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <div className="flex flex-col gap-5 p-5 pb-0 sm:p-6 sm:pb-0">
      <div className="flex items-start gap-3">
        <h2 id={titleId} tabIndex={-1} data-autofocus className="min-w-0 flex-1 text-lg leading-snug font-semibold break-words">
          {t("title", { name: candidateName })}
        </h2>
        <DialogCloseButton onClose={onClose} />
      </div>

      {load.status === "loading" && <TeamSkeleton label={t("loading")} />}
      {load.status === "gone" && (
        <p role="status" className="text-sm">
          {t("unavailable")}
        </p>
      )}
      {load.status === "failed" && (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-sm text-destructive">
            {t("loadFailed")}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setLoad({ status: "loading" });
              // El botón se desmonta: el foco pasa al título de la ventana.
              document.getElementById(titleId)?.focus();
              void refresh();
            }}
          >
            {t("retry")}
          </Button>
        </div>
      )}
      {load.status === "ok" && (
        <TeamBody
          applicationId={applicationId}
          candidateName={candidateName}
          requirements={requirements}
          detail={load.detail}
          draft={draft}
          onDraft={onDraft}
          ratingDraft={ratingDraft}
          onRatingDraft={onRatingDraft}
          refresh={refresh}
          onNotice={setNotice}
          onGone={() => setLoad({ status: "gone" })}
        />
      )}

      {/* El pie queda a la vista aunque la ventana se desplace. Las confirmaciones se anuncian acá (un aviso flotante quedaría
          detrás de la ventana) y el lugar está siempre reservado, así que nada salta. */}
      <div className="sticky bottom-0 -mx-5 flex items-center justify-between gap-3 border-t border-border bg-card px-5 py-3 sm:-mx-6 sm:px-6">
        <p role="status" className="min-h-5 min-w-0 flex-1 text-sm break-words text-primary">
          {notice}
        </p>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("close")}
        </Button>
      </div>
    </div>
  );
}

/** Mientras llega el detalle: la forma de lo que viene (calificaciones, notas y el comienzo de la escala), sin que nada salte. */
function TeamSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-5">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-[4.5rem] w-full rounded-lg" />
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-5 w-16" />
          <Skeleton className="h-24 w-full rounded-lg" />
        </div>
        <div className="flex flex-col gap-2 border-t border-border pt-5">
          <Skeleton className="h-5 w-36" />
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-10 w-full rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}

function TeamBody({
  applicationId,
  candidateName,
  requirements,
  detail,
  draft,
  onDraft,
  ratingDraft,
  onRatingDraft,
  refresh,
  onNotice,
  onGone,
}: {
  applicationId: string;
  candidateName: string;
  requirements: string[];
  detail: TeamDetail;
  draft: string;
  onDraft: (value: string) => void;
  ratingDraft: RatingDraft | null;
  onRatingDraft: (value: RatingDraft | null) => void;
  refresh: () => Promise<void>;
  onNotice: (text: string) => void;
  onGone: () => void;
}) {
  const t = useTranslations("Applicants.team");
  const tForm = useTranslations("Form");
  const tConfirm = useTranslations("Confirm");
  const format = useFormatter();
  const id = useId();
  const mine = detail.evaluations.find((e) => e.mine) ?? null;

  // Lo elegido para la calificación propia. Mientras no se toque nada es lo guardado (o ningún nivel marcado, si no hay);
  // lo que se elige sin guardar vive en la tarjeta, así que sobrevive a cerrar la ventana.
  const savedScores: Record<string, string> = Object.fromEntries((mine?.criteria ?? []).map((c) => [c.name, String(c.score)]));
  const rating = ratingDraft ? ratingDraft.rating : (mine?.rating ?? null);
  const scores = ratingDraft ? ratingDraft.scores : savedScores;
  const unsaved = ratingDraft != null && (rating !== (mine?.rating ?? null) || scoresKey(scores) !== scoresKey(savedScores));
  const setRating = (value: number | null) => onRatingDraft({ rating: value, scores });
  const setScore = (name: string, value: string) => onRatingDraft({ rating, scores: { ...scores, [name]: value } });
  // Abierta al empezar solo si ya había puntajes (guardados o elegidos); después la maneja quien escribe.
  const [criteriaOpen] = useState(() => scoresKey(scores) !== "");
  const [ratingError, setRatingError] = useState<"required" | "too_many" | FormErrorCode | null>(null);
  const [noteError, setNoteError] = useState<FieldError | FormErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  const ratingFieldset = useRef<HTMLFieldSetElement>(null);
  const notesHeading = useRef<HTMLHeadingElement>(null);
  const noteField = useRef<HTMLTextAreaElement>(null);

  // Los requisitos de hoy y los que esta cuenta ya había puntuado (la empresa pudo quitarlos de la oferta después).
  const criteriaNames = [...new Set([...requirements, ...(mine?.criteria ?? []).map((c) => c.name)])];
  const levelName = (level: number) => t(`levels.l${level as Rating}`);
  const levelText = (level: number) => `${level} ${levelName(level)}`;
  const formatDate = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });

  /** Corre una acción, y si salió bien vuelve a pedir el detalle (así se ve lo de todo el equipo y se actualiza la tarjeta). */
  function run(action: () => Promise<TeamResult>, onOk: () => string, onError: (result: Extract<TeamResult, { status: "error" }>) => void, afterRefresh?: () => void) {
    onNotice("");
    startTransition(async () => {
      try {
        const result = await action();
        if (result.status === "ok") {
          const text = onOk();
          await refresh();
          onNotice(text);
          afterRefresh?.();
          return;
        }
        if (result.formError === "not_found") return onGone();
        onError(result);
      } catch {
        // Sin conexión: se conserva todo lo escrito y se avisa.
        onError({ status: "error", fieldErrors: {}, formError: "unknown" });
      }
    });
  }

  function saveRating(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRatingError(null);
    if (rating == null || !isRating(rating)) {
      setRatingError("required");
      ratingFieldset.current?.querySelector<HTMLElement>("input")?.focus();
      return;
    }
    const criteria = criteriaNames.flatMap((name) => (scores[name] ? [{ name, score: Number(scores[name]) }] : []));
    if (criteria.length > MAX_CRITERIA) return setRatingError("too_many");
    run(
      () => saveTeamEvaluation({ applicationId, rating, criteria }),
      () => {
        // Lo guardado pasa a ser lo elegido: sin cambios pendientes, y sin un parpadeo con lo viejo mientras se vuelve a pedir.
        onRatingDraft({ rating, scores: Object.fromEntries(criteria.map((c) => [c.name, String(c.score)])) });
        return t("rating.saved");
      },
      (result) => setRatingError(result.formError ?? "unknown")
    );
  }

  function removeRating(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRatingError(null);
    run(
      () => removeTeamEvaluation({ applicationId }),
      () => {
        onRatingDraft({ rating: null, scores: {} });
        return t("rating.removed");
      },
      (result) => setRatingError(result.formError ?? "unknown"),
      // El botón de quitar desaparece: el foco pasa a la primera opción de la escala.
      () => ratingFieldset.current?.querySelector<HTMLElement>("input")?.focus()
    );
  }

  function addNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNoteError(null);
    run(
      () => addTeamNote({ applicationId, body: draft }),
      () => t("notes.added"),
      (result) => {
        const fieldError = result.fieldErrors.body;
        setNoteError(fieldError ?? result.formError ?? "unknown");
        // Un error del campo (nota vacía): el foco vuelve al campo, que lo lee como su descripción.
        if (fieldError) noteField.current?.focus();
      },
      // Se vacía el campo recién cuando la nota quedó guardada: si falla, lo escrito no se pierde.
      () => onDraft("")
    );
  }

  function deleteNote(noteId: string) {
    run(
      () => deleteTeamNote({ noteId }),
      () => t("notes.deleted"),
      (result) => setNoteError(result.formError ?? "unknown"),
      () => notesHeading.current?.focus()
    );
  }

  const noteErrorText =
    noteError == null
      ? null
      : typeof noteError === "string"
        ? noteError === "limit_reached"
          ? t("errors.limit")
          : tForm(`errors.${noteError}`)
        : tForm(`errors.${noteError.code}`, { limit: noteError.limit ?? 0 });

  return (
    <>
      <section aria-labelledby={`${id}-team`} className="flex flex-col gap-2">
        <h3 id={`${id}-team`} className="text-base font-semibold">
          {t("evaluations.title")}
        </h3>
        {detail.evaluations.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("evaluations.empty")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {detail.evaluations.map((evaluation, index) => (
              <li key={index} className="flex flex-col gap-1 rounded-lg bg-muted/60 p-3 text-sm">
                <p className="font-medium break-words">
                  {evaluation.mine ? t("you") : (evaluation.author ?? t("formerMember"))} · {levelText(evaluation.rating)}
                </p>
                {evaluation.criteria.length > 0 && (
                  <p className="text-muted-foreground break-words">{evaluation.criteria.map((c) => `${c.name}: ${levelText(c.score)}`).join(" · ")}</p>
                )}
                <p className="text-xs text-muted-foreground">{formatDate(evaluation.updated_at)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={`${id}-notes`} className="flex flex-col gap-3">
        <h3 id={`${id}-notes`} ref={notesHeading} tabIndex={-1} className="text-base font-semibold">
          {t("notes.title")}
        </h3>
        {detail.notes.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("notes.empty")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {detail.notes.map((note) => {
              const author = note.mine ? t("you") : (note.author ?? t("formerMember"));
              return (
                <li key={note.id} className="flex flex-col gap-1.5 rounded-lg bg-muted/60 p-3 text-sm">
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{author}</span> · {formatDate(note.created_at)}
                  </p>
                  <p className="whitespace-pre-wrap break-words">{note.body}</p>
                  {note.can_delete && (
                    <form
                      className="self-start"
                      onSubmit={(event) => {
                        event.preventDefault();
                        deleteNote(note.id);
                      }}
                    >
                      <ConfirmButton
                        title={t("notes.deleteTitle")}
                        description={t("notes.deleteDescription")}
                        confirmLabel={tConfirm("delete")}
                        ariaLabel={note.mine ? t("notes.deleteMine") : t("notes.deleteLabel", { author })}
                      >
                        <Trash2 aria-hidden="true" />
                        {t("notes.delete")}
                      </ConfirmButton>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Lo propio va al final: primero se lee lo que escribió el equipo y después se califica y se escribe. */}
      <div className="flex flex-col gap-5 border-t border-border pt-5">
        <form onSubmit={saveRating} noValidate className="flex flex-col gap-3">
          <fieldset ref={ratingFieldset} className="flex flex-col gap-2" aria-describedby={ratingError ? `${id}-rating-error` : undefined}>
            <legend className="mb-1 text-base font-semibold">{t("rating.legend")}</legend>
            <p className="mb-1 text-sm text-muted-foreground">{t("rating.notice")}</p>
            {RATING_LEVELS.map((level) => (
              <label
                key={level}
                className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg bg-secondary px-3 py-2 text-sm has-checked:bg-primary/10 has-checked:text-primary"
              >
                <input
                  type="radio"
                  name={`${id}-rating`}
                  value={level}
                  checked={rating === level}
                  onChange={() => {
                    setRating(level);
                    setRatingError(null);
                  }}
                  aria-invalid={ratingError === "required" ? true : undefined}
                  className="size-4 shrink-0 accent-primary"
                />
                <span className="font-semibold tabular-nums">{level}</span> <span>{levelName(level)}</span>
              </label>
            ))}
          </fieldset>

          {criteriaNames.length > 0 && (
            <details open={criteriaOpen} className="group rounded-lg border border-border">
              <summary className="flex min-h-10 cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm font-medium">
                {t("rating.criteriaToggle")}
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <div className="flex flex-col gap-3 px-3 pb-3">
                {criteriaNames.map((name, index) => (
                  <div key={name} className="flex flex-col gap-1.5">
                    <Label htmlFor={`${id}-criterion-${index}`} className="leading-snug break-words">
                      {name}
                    </Label>
                    <NativeSelect
                      id={`${id}-criterion-${index}`}
                      value={scores[name] ?? ""}
                      onChange={(event) => setScore(name, event.target.value)}
                    >
                      <option value="">{t("rating.unscored")}</option>
                      {RATING_LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {levelText(level)}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                ))}
              </div>
            </details>
          )}

          {ratingError && (
            <p id={`${id}-rating-error`} role="alert" className="text-sm text-destructive">
              {ratingError === "required" ? t("rating.required") : ratingError === "too_many" ? t("rating.tooMany") : ratingError === "limit_reached" ? t("errors.limit") : tForm(`errors.${ratingError}`)}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Button type="submit" disabled={pending}>
              {pending ? t("rating.saving") : t("rating.save")}
            </Button>
            {unsaved && <p className="text-sm text-muted-foreground">{t("rating.unsaved")}</p>}
          </div>
        </form>
        {mine && (
          <form onSubmit={removeRating}>
            <ConfirmButton
              title={t("rating.removeTitle")}
              description={t("rating.removeDescription", { name: candidateName })}
              confirmLabel={tConfirm("remove")}
            >
              {t("rating.remove")}
            </ConfirmButton>
          </form>
        )}

        <form onSubmit={addNote} noValidate className="flex flex-col gap-3">
          <Field id={`${id}-note`} name="body" label={t("notes.label")} required hint={t("notes.notice")} error={typeof noteError === "object" && noteError ? noteError : undefined}>
            {(p) => (
              <Textarea {...p} ref={noteField} value={draft} maxLength={NOTE_MAX_LENGTH} rows={3} onChange={(event) => onDraft(event.target.value)} />
            )}
          </Field>
          {/* El campo corta en el límite: el contador avisa antes de que un texto pegado quede recortado en silencio. */}
          <p aria-hidden="true" className="-mt-1 text-right text-xs text-muted-foreground tabular-nums">
            {draft.length}/{NOTE_MAX_LENGTH}
          </p>
          {noteErrorText && typeof noteError === "string" && (
            <p role="alert" className="text-sm text-destructive">
              {noteErrorText}
            </p>
          )}
          <div>
            {/* La acción principal de la ventana es guardar la calificación: agregar una nota es secundaria. */}
            <Button type="submit" variant="outline" disabled={pending}>
              {pending ? t("notes.adding") : t("notes.add")}
            </Button>
          </div>
        </form>
      </div>
    </>
  );
}
