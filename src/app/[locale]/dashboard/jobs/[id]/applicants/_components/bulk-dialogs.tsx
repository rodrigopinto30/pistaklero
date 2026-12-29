"use client";

import { useFormatter, useTranslations } from "next-intl";
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState, useTransition } from "react";
import { useAccountId } from "@/components/account/account-context";
import { FeedbackFields, type FeedbackJob } from "@/components/applications/feedback-fields";
import { DialogCloseButton, ModalDialog } from "@/components/calendar/modal-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  type BulkActionResult,
  type BulkErrorCode,
  type BulkStage,
  type BulkSummary,
  type BulkTab,
  bulkDraftKey,
  bulkStagesFor,
  MAX_BULK,
  MAX_DIRECT_MESSAGE,
} from "@/lib/applicants/bulk";
import { bulkMessageApplicants, bulkMoveApplications, bulkRejectApplications } from "../bulk-actions";
import type { BulkKind } from "./bulk-bar";

/** Una de las personas elegidas, con lo que hace falta para mostrarla y saber si se le puede escribir. */
export type BulkPerson = { id: string; name: string; canMessage: boolean };

/** El tablero se entera de lo que se hizo: deja elegidas a quienes quedaron por un límite y muestra el aviso. */
export type OnApplied = (summary: BulkSummary, notice: string) => void;

type DialogProps = {
  jobId: string;
  people: BulkPerson[];
  open: boolean;
  onClose: () => void;
  onApplied: OnApplied;
};

/**
 * Las tres ventanas de las acciones masivas. Siempre están montadas (cerradas no se ven ni se leen): así lo que se tildó,
 * la etapa y el mensaje se conservan al cerrar con Escape, con la X o con Cancelar, y están al reabrir. Ninguna se
 * cierra con un clic afuera.
 */
export function BulkDialogs({
  jobId,
  job,
  tab,
  people,
  open,
  onClose,
  onApplied,
}: {
  jobId: string;
  job: FeedbackJob;
  tab: BulkTab;
  people: BulkPerson[];
  open: BulkKind | null;
  onClose: () => void;
  onApplied: OnApplied;
}) {
  const shared = { jobId, people, onClose, onApplied };
  return (
    <>
      <MoveDialog {...shared} tab={tab} open={open === "move"} />
      <RejectDialog {...shared} job={job} open={open === "reject"} />
      <MessageDialog {...shared} open={open === "message"} />
    </>
  );
}

// --- Lo común: ejecutar, errores, resultado ----------------------------------------------------------------------------

type Phase = { kind: "form" } | { kind: "result"; summary: BulkSummary; names: Record<string, string> };

/**
 * Corre una acción masiva una sola vez por clic (el doble clic no manda dos), deja el error en la ventana con todo lo
 * escrito, y si no se pudo con alguien muestra el resultado con nombres en vez de cerrar.
 */
function useBulkRun({ onClose, onApplied, reset }: { onClose: () => void; onApplied: OnApplied; reset: () => void }) {
  const t = useTranslations("Applicants.bulk");
  const [phase, setPhase] = useState<Phase>({ kind: "form" });
  const [error, setError] = useState<BulkErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  // El foco va al error, o al resultado cuando aparece.
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  useEffect(() => {
    if (phase.kind === "result") resultRef.current?.focus();
  }, [phase]);

  const run = (execute: () => Promise<BulkActionResult>, people: BulkPerson[], doneNotice: (done: number) => string) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    startTransition(async () => {
      try {
        let result: BulkActionResult;
        try {
          result = await execute();
        } catch {
          // Sin conexión o el servidor no contestó: no sabemos si se hizo; la ventana lo dice y deja reintentar.
          result = { status: "error", code: "unknown" };
        }
        if (result.status === "error") {
          setError(result.code);
          return;
        }
        const { summary } = result;
        const failed = summary.failed.length;
        const notice =
          failed === 0
            ? doneNotice(summary.done.length)
            : [
                t("result.noticePartial", { done: summary.done.length, total: summary.done.length + failed, failed }),
                summary.retry.length > 0 ? t("result.retry", { count: summary.retry.length }) : "",
              ]
                .filter(Boolean)
                .join(" ");
        onApplied(summary, notice);
        if (failed === 0) {
          reset();
          onClose();
        } else {
          setPhase({ kind: "result", summary, names: Object.fromEntries(people.map((person) => [person.id, person.name])) });
        }
      } finally {
        busy.current = false;
      }
    });
  };

  /**
   * Cerrar la ventana: si estaba mostrando el resultado, esa tanda ya terminó y vuelve el formulario. Se vacía salvo que
   * alguien haya quedado por reintentar (límite de mensajes): ahí se conserva lo escrito para mandarlo de nuevo.
   */
  const close = () => {
    if (phase.kind === "result") {
      setPhase({ kind: "form" });
      if (phase.summary.retry.length === 0) reset();
    }
    setError(null);
    onClose();
  };

  return { phase, error, pending, errorRef, resultRef, run, close };
}

/** `busy`: la acción está en curso; no se puede cerrar hasta que termine (el pedido ya salió y se completa igual). */
function Frame({
  titleId,
  title,
  autofocus = true,
  busy = false,
  onClose,
  children,
}: {
  titleId: string;
  title: string;
  autofocus?: boolean;
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <h2 id={titleId} tabIndex={-1} data-autofocus={autofocus ? "" : undefined} className="min-w-0 flex-1 text-lg leading-snug font-semibold break-words">
          {title}
        </h2>
        <DialogCloseButton onClose={onClose} disabled={busy} />
      </div>
      {children}
    </div>
  );
}

function ErrorMessage({ code, errorRef }: { code: BulkErrorCode | null; errorRef: React.Ref<HTMLParagraphElement> }) {
  const t = useTranslations("Applicants.bulk.errors");
  if (!code) return null;
  return (
    <p ref={errorRef} tabIndex={-1} role="alert" className="text-sm text-destructive">
      {t(code, { max: code === "invalid_body" ? MAX_DIRECT_MESSAGE : MAX_BULK })}
    </p>
  );
}

function Footer({ onCancel, submit, pending, disabled = false }: { onCancel: () => void; submit: string; pending: boolean; disabled?: boolean }) {
  const t = useTranslations("Applicants.bulk");
  const tConfirm = useTranslations("Confirm");
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
        {tConfirm("cancel")}
      </Button>
      <Button type="submit" disabled={pending || disabled}>
        {pending ? t("sending") : submit}
      </Button>
    </div>
  );
}

/** A quiénes afecta, con los nombres a la vista si se quiere comprobar antes de confirmar. */
function PeopleList({ people }: { people: BulkPerson[] }) {
  const t = useTranslations("Applicants.bulk");
  return (
    <details className="rounded-xl bg-muted/60 px-3 text-sm">
      <summary className="min-h-10 cursor-pointer py-2.5 font-medium">{t("people", { count: people.length })}</summary>
      <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto pb-3">
        {people.map((person) => (
          <li key={person.id} className="break-words">
            {person.name}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Lo que pasó cuando no se pudo con todas: con quiénes no, y por qué. */
function ResultView({ phase, resultRef, onClose }: { phase: Extract<Phase, { kind: "result" }>; resultRef: React.Ref<HTMLDivElement>; onClose: () => void }) {
  const t = useTranslations("Applicants.bulk");
  const tApplicants = useTranslations("Applicants");
  const { summary, names } = phase;
  const failed = summary.failed.length;
  return (
    <div className="flex flex-col gap-4">
      <div ref={resultRef} tabIndex={-1} role="status" className="flex flex-col gap-3 text-sm">
        <p>{t("result.partial", { done: summary.done.length, total: summary.done.length + failed, failed })}</p>
        <ul className="flex max-h-60 flex-col gap-1.5 overflow-y-auto">
          {summary.failed.map((item) => (
            <li key={item.id} className="break-words">
              <span className="font-medium">{names[item.id] ?? tApplicants("unavailable")}</span>: {t(`result.reasons.${item.code}`)}
            </li>
          ))}
        </ul>
        {summary.retry.length > 0 && <p>{t("result.retry", { count: summary.retry.length })}</p>}
      </div>
      <div className="flex justify-end">
        <Button type="button" onClick={onClose}>
          {t("close")}
        </Button>
      </div>
    </div>
  );
}

// --- Mover -------------------------------------------------------------------------------------------------------------------

function MoveDialog({ jobId, tab, people, open, onClose, onApplied }: DialogProps & { tab: BulkTab }) {
  const t = useTranslations("Applicants.bulk");
  const account = useAccountId();
  const id = useId();
  const stages = bulkStagesFor(tab);
  const [choice, setChoice] = useState<BulkStage | null>(null);
  const stage = choice && stages.includes(choice) ? choice : stages[0];
  const count = people.length;
  const stageLabel = stage ? t(`stages.${stage}`) : "";
  const { phase, error, pending, errorRef, resultRef, run, close } = useBulkRun({ onClose, onApplied, reset: () => setChoice(null) });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!stage || count === 0) return;
    run(
      () => bulkMoveApplications({ jobId, applicationIds: people.map((person) => person.id), to: stage, account: account ?? undefined }),
      people,
      (done) => t("moveDialog.done", { count: done, stage: stageLabel })
    );
  };

  return (
    <ModalDialog open={open} onClose={close} labelledBy={`${id}-title`} locked={pending}>
      <Frame titleId={`${id}-title`} title={phase.kind === "result" ? t("result.title") : t("moveDialog.title", { count })} onClose={close} busy={pending}>
        {phase.kind === "result" && <ResultView phase={phase} resultRef={resultRef} onClose={close} />}
        <div hidden={phase.kind === "result"}>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">{t("moveDialog.description")}</p>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-stage`}>{t("moveDialog.stage")}</Label>
              <NativeSelect id={`${id}-stage`} value={stage ?? ""} onChange={(event) => setChoice(event.currentTarget.value as BulkStage)}>
                {stages.map((value) => (
                  <option key={value} value={value}>
                    {t(`stages.${value}`)}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <p className="text-sm font-medium">{t("moveDialog.confirm", { count, stage: stageLabel })}</p>
            <PeopleList people={people} />
            <ErrorMessage code={error} errorRef={errorRef} />
            <Footer onCancel={close} submit={t("moveDialog.submit", { count })} pending={pending} disabled={count === 0 || !stage} />
          </form>
        </div>
      </Frame>
    </ModalDialog>
  );
}

// --- Descartar -----------------------------------------------------------------------------------------------------------

function RejectDialog({ jobId, job, people, open, onClose, onApplied }: DialogProps & { job: FeedbackJob }) {
  const t = useTranslations("Applicants.bulk");
  const account = useAccountId();
  const id = useId();
  const count = people.length;
  // Al terminar, el formulario vuelve a empezar (con otra `key` se vacían las casillas y el mensaje).
  const [round, setRound] = useState(0);
  const { phase, error, pending, errorRef, resultRef, run, close } = useBulkRun({ onClose, onApplied, reset: () => setRound((value) => value + 1) });

  // Se envía a mano (sin el reinicio automático del formulario): después de un error no se pierde lo tildado.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (count === 0) return;
    const data = new FormData(event.currentTarget);
    run(
      () =>
        bulkRejectApplications({
          jobId,
          applicationIds: people.map((person) => person.id),
          skills: data.getAll("skills").filter((value): value is string => typeof value === "string"),
          criteria: data.getAll("criteria").filter((value): value is string => typeof value === "string"),
          message: String(data.get("message") ?? ""),
          account: account ?? undefined,
        }),
      people,
      (done) => t("rejectDialog.done", { count: done })
    );
  };

  return (
    <ModalDialog open={open} onClose={close} labelledBy={`${id}-title`} locked={pending}>
      <Frame titleId={`${id}-title`} title={phase.kind === "result" ? t("result.title") : t("rejectDialog.title", { count })} onClose={close} busy={pending}>
        {phase.kind === "result" && <ResultView phase={phase} resultRef={resultRef} onClose={close} />}
        <div hidden={phase.kind === "result"}>
          <form onSubmit={submit} className="flex flex-col gap-5">
            <p className="text-sm text-muted-foreground">{t("rejectDialog.description")}</p>
            <FeedbackFields
              key={round}
              idPrefix={`${id}-fb`}
              mode="reject"
              many
              job={job}
              invalid={error === "feedback_required" || error === "invalid_feedback"}
            />
            <p className="text-sm font-medium">{t("rejectDialog.warning")}</p>
            <PeopleList people={people} />
            <ErrorMessage code={error} errorRef={errorRef} />
            <Footer onCancel={close} submit={t("rejectDialog.submit", { count })} pending={pending} disabled={count === 0} />
          </form>
        </div>
      </Frame>
    </ModalDialog>
  );
}

// --- Escribir -------------------------------------------------------------------------------------------------------------

function MessageDialog({ jobId, people, open, onClose, onApplied }: DialogProps) {
  const t = useTranslations("Applicants.bulk");
  const format = useFormatter();
  const account = useAccountId();
  const id = useId();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [hasText, setHasText] = useState(false);
  const storageKey = bulkDraftKey(jobId, account);
  // A quiénes se les puede escribir: quien bloqueó a la empresa o no tiene perfil disponible se saltea.
  const sendable = people.filter((person) => person.canMessage);
  const skipped = people.filter((person) => !person.canMessage);
  const count = sendable.length;

  const saveDraft = (value: string) => {
    try {
      if (value) sessionStorage.setItem(storageKey, value);
      else sessionStorage.removeItem(storageKey);
    } catch {
      // Sin almacenamiento: el borrador no sobrevive a una recarga, nada más.
    }
  };

  const { phase, error, pending, errorRef, resultRef, run, close } = useBulkRun({
    onClose,
    onApplied,
    reset: () => {
      if (textarea.current) textarea.current.value = "";
      setHasText(false);
      saveDraft("");
    },
  });

  // Al cargar vuelve el borrador (el chat hace lo mismo): se avisa con «input», como si se tipeara.
  useEffect(() => {
    const element = textarea.current;
    if (!element || element.value) return;
    try {
      element.value = sessionStorage.getItem(storageKey) ?? "";
    } catch {
      // Ídem.
    }
    if (element.value) element.dispatchEvent(new Event("input", { bubbles: true }));
  }, [storageKey]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (count === 0) return;
    run(
      () =>
        bulkMessageApplicants({
          jobId,
          applicationIds: sendable.map((person) => person.id),
          body: String(new FormData(event.currentTarget).get("body") ?? ""),
          account: account ?? undefined,
        }),
      people,
      (done) => t("messageDialog.done", { count: done })
    );
  };

  return (
    <ModalDialog open={open} onClose={close} labelledBy={`${id}-title`} locked={pending}>
      <Frame titleId={`${id}-title`} title={phase.kind === "result" ? t("result.title") : t("messageDialog.title", { count })} autofocus={false} onClose={close} busy={pending}>
        {phase.kind === "result" && <ResultView phase={phase} resultRef={resultRef} onClose={close} />}
        <div hidden={phase.kind === "result"}>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">{t("messageDialog.description")}</p>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-body`}>{t("messageDialog.label")}</Label>
              <Textarea
                ref={textarea}
                id={`${id}-body`}
                name="body"
                data-autofocus=""
                rows={6}
                maxLength={MAX_DIRECT_MESSAGE}
                aria-describedby={`${id}-hint`}
                onInput={(event) => {
                  const value = event.currentTarget.value;
                  setHasText(value.trim().length > 0);
                  saveDraft(value);
                }}
              />
              <p id={`${id}-hint`} className="text-sm text-muted-foreground">
                {t("messageDialog.hint", { max: MAX_DIRECT_MESSAGE })}
              </p>
            </div>
            {skipped.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {count === 0 ? t("messageDialog.none") : t("messageDialog.skipped", { names: format.list(skipped.map((person) => person.name)) })}
              </p>
            )}
            <PeopleList people={sendable} />
            <ErrorMessage code={error} errorRef={errorRef} />
            <Footer onCancel={close} submit={t("messageDialog.submit", { count })} pending={pending} disabled={count === 0 || !hasText} />
          </form>
        </div>
      </Frame>
    </ModalDialog>
  );
}
