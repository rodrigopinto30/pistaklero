"use client";

import { ExternalLink, Pencil, Trash2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useRef, useState, useTransition } from "react";
import { deleteEvent, saveEvent } from "@/app/[locale]/calendar/actions";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { notify } from "@/components/toaster";
import { addDays, type DayKey, keyOfUtc, localDayKey, parseDayKey } from "@/lib/calendar/dates";
import { type CalendarEvent, EVENT_KINDS, type EventInput, type EventKind } from "@/lib/calendar/events";
import type { FieldError, FormErrorCode } from "@/lib/forms";
import { cn } from "@/lib/utils";
import { formatWhen } from "./format";
import { KIND_STYLES } from "./kinds";

const DAY_MS = 86_400_000;

/** Lo que muestra la ventana: el detalle de un evento, o el formulario para crear uno nuevo o cambiar uno. */
export type DialogState =
  | { mode: "detail"; event: CalendarEvent }
  | { mode: "form"; event?: CalendarEvent; day: DayKey; minutes?: number };

type Values = {
  title: string;
  kind: EventKind;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  location: string;
  meetingUrl: string;
  description: string;
};

const pad = (value: number) => String(value).padStart(2, "0");
const timeOf = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** La fecha y la hora que escribió la persona, como un instante en la zona de este navegador (o null si falta algo). */
function toLocal(date: string, time: string): Date | null {
  if (!parseDayKey(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const value = new Date(`${date}T${time}:00`);
  return Number.isNaN(value.getTime()) ? null : value;
}

function initialValues(state: Extract<DialogState, { mode: "form" }>): Values {
  const { event } = state;
  if (event) {
    const base = { title: event.title, kind: event.kind, allDay: event.allDay, location: event.location, meetingUrl: event.meetingUrl, description: event.description };
    if (event.allDay) {
      return { ...base, startDate: keyOfUtc(Date.parse(event.startsAt)), startTime: "09:00", endDate: keyOfUtc(Date.parse(event.endsAt) - DAY_MS), endTime: "10:00" };
    }
    const [start, end] = [new Date(event.startsAt), new Date(event.endsAt)];
    return { ...base, startDate: localDayKey(start), startTime: timeOf(start), endDate: localDayKey(end), endTime: timeOf(end) };
  }
  // Nuevo: a la hora que se tocó, o la próxima hora en punto si es hoy, o las 9 de la mañana.
  const [year, month, day] = state.day.split("-").map(Number);
  const now = new Date();
  const fallback = state.day === localDayKey(now) ? Math.min((now.getHours() + 1) * 60, 22 * 60) : 9 * 60;
  const start = new Date(year, month - 1, day, 0, state.minutes ?? fallback);
  const end = new Date(start.getTime() + 3_600_000);
  return {
    title: "",
    kind: "meeting",
    allDay: false,
    startDate: localDayKey(start),
    startTime: timeOf(start),
    endDate: localDayKey(end),
    endTime: timeOf(end),
    location: "",
    meetingUrl: "",
    description: "",
  };
}

/** Al cambiar el inicio, el fin se corre igual para que el evento dure lo mismo (como en Google Calendar). */
function withMovedEnd(before: Values, patch: Partial<Values>): Values {
  const next = { ...before, ...patch };
  if (!("startDate" in patch || "startTime" in patch)) return next;
  if (next.allDay) {
    const [oldStart, oldEnd, newStart] = [parseDayKey(before.startDate), parseDayKey(before.endDate), parseDayKey(next.startDate)];
    if (oldStart && oldEnd && newStart) {
      const days = Math.max(0, Math.round((Date.parse(oldEnd) - Date.parse(oldStart)) / DAY_MS));
      next.endDate = addDays(newStart, days);
    }
    return next;
  }
  const [oldStart, oldEnd, newStart] = [toLocal(before.startDate, before.startTime), toLocal(before.endDate, before.endTime), toLocal(next.startDate, next.startTime)];
  if (newStart) {
    const duration = oldStart && oldEnd && oldEnd >= oldStart ? oldEnd.getTime() - oldStart.getTime() : 3_600_000;
    const end = new Date(newStart.getTime() + duration);
    next.endDate = localDayKey(end);
    next.endTime = timeOf(end);
  }
  return next;
}

/** Lo que se manda al servidor, o los errores que se pueden ver sin preguntarle (campos vacíos o fechas imposibles). */
function buildInput(values: Values, id: string | undefined): { input: EventInput } | { errors: Record<string, FieldError> } {
  const errors: Record<string, FieldError> = {};
  let startsAt = "";
  let endsAt = "";
  if (!values.title.trim()) errors.title = { code: "required" };
  if (values.allDay) {
    const [start, end] = [parseDayKey(values.startDate), parseDayKey(values.endDate)];
    if (!start) errors.startDate = { code: "required" };
    if (!end) errors.endDate = { code: "required" };
    if (start && end) {
      if (end < start) errors.endDate = { code: "end_before_start" };
      startsAt = new Date(`${start}T00:00:00.000Z`).toISOString();
      endsAt = new Date(`${addDays(end, 1)}T00:00:00.000Z`).toISOString();
    }
  } else {
    const [start, end] = [toLocal(values.startDate, values.startTime), toLocal(values.endDate, values.endTime)];
    if (!parseDayKey(values.startDate)) errors.startDate = { code: "required" };
    else if (!start) errors.startTime = { code: "required" };
    if (!parseDayKey(values.endDate)) errors.endDate = { code: "required" };
    else if (!end) errors.endTime = { code: "required" };
    if (start && end) {
      if (end < start) errors.endDate = { code: "end_before_start" };
      startsAt = start.toISOString();
      endsAt = end.toISOString();
    }
  }
  if (Object.keys(errors).length > 0) return { errors };
  return {
    input: {
      id,
      title: values.title,
      kind: values.kind,
      description: values.description,
      location: values.location,
      meetingUrl: values.meetingUrl,
      allDay: values.allDay,
      startsAt,
      endsAt,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  };
}

/**
 * La ventana del calendario: el detalle de un evento (con editar y eliminar) o el formulario para crear o cambiar uno.
 * Es un <dialog> nativo y modal: atrapa el foco, Esc lo cierra y el foco vuelve a lo que lo abrió.
 */
export function EventDialog({
  state,
  onClose,
  onEdit,
  onDone,
}: {
  state: DialogState | null;
  onClose: () => void;
  onEdit: (event: CalendarEvent) => void;
  /** Se guardó o se eliminó algo: la pantalla vuelve a pedir los eventos. */
  onDone: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedOnBackdrop = useRef(false);
  const id = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (state && !element.open) {
      element.showModal();
      // El <dialog> nativo no mira el autoFocus de React: el foco va al campo que lo pide (si no, al primer control).
      // En una pantalla táctil no: enfocar el título abriría el teclado y taparía el formulario antes de verlo.
      if (!window.matchMedia("(pointer: coarse)").matches) element.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!state && element.open) element.close();
  }, [state]);

  const t = useTranslations("Calendar");

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      onClose={() => {
        if (state) onClose();
      }}
      // Un clic en el fondo oscuro (que es el propio <dialog>) cierra el detalle, siempre que haya empezado y terminado
      // ahí (soltar el mouse afuera después de elegir texto no cierra nada). El formulario no se cierra así: se perdería lo escrito.
      onPointerDown={(event) => {
        pressedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && pressedOnBackdrop.current && state?.mode === "detail") onClose();
        pressedOnBackdrop.current = false;
      }}
      className="mx-auto mt-[4dvh] mb-auto max-h-[calc(96dvh-1rem)] w-[min(34rem,calc(100%-2rem))] overflow-y-auto overscroll-contain rounded-2xl bg-card p-0 text-foreground shadow-soft-lg backdrop:bg-black/50"
    >
      {state?.mode === "detail" && <EventDetail key={state.event.id} event={state.event} titleId={`${id}-title`} onClose={onClose} onEdit={onEdit} onDone={onDone} />}
      {state?.mode === "form" && (
        <EventForm key={`${state.event?.id ?? "new"}-${state.day}-${state.minutes ?? ""}`} state={state} heading={state.event ? t("form.editTitle") : t("form.newTitle")} titleId={`${id}-title`} onClose={onClose} onDone={onDone} />
      )}
    </dialog>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  const t = useTranslations("Calendar");
  return (
    <button type="button" onClick={onClose} aria-label={t("form.close")} className="-mt-1 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
      <X aria-hidden="true" className="size-5" />
    </button>
  );
}

function EventDetail({
  event,
  titleId,
  onClose,
  onEdit,
  onDone,
}: {
  event: CalendarEvent;
  titleId: string;
  onClose: () => void;
  onEdit: (event: CalendarEvent) => void;
  onDone: () => void;
}) {
  const t = useTranslations("Calendar");
  const tForm = useTranslations("Form");
  const locale = useLocale();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<FormErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  const cancel = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  const { icon: Icon, chip } = KIND_STYLES[event.kind];
  const safeLink = /^https:\/\//.test(event.meetingUrl) ? event.meetingUrl : "";

  // Al preguntar, el foco va a "Cancelar"; al arrepentirse, vuelve a "Eliminar" (no se pierde en la página).
  useEffect(() => {
    if (confirming) {
      asked.current = true;
      cancel.current?.focus();
    } else if (asked.current) deleteButton.current?.focus();
  }, [confirming]);

  function remove() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await deleteEvent(event.id);
        if (result.status === "deleted") {
          notify(t("form.deleted"));
          onDone();
        } else {
          setError(result.formError);
          setConfirming(false);
        }
      } catch {
        // Sin conexión: la acción ni llega al servidor.
        setError("unknown");
        setConfirming(false);
      }
    });
  }

  return (
    <div className="flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", chip)}>
          <Icon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id={titleId} className="text-lg leading-snug font-semibold break-words">
            {event.title}
          </h2>
          <p className="text-sm text-muted-foreground">{t(`kinds.${event.kind}`)}</p>
        </div>
        <CloseButton onClose={onClose} />
      </div>

      <dl className="flex flex-col gap-3 text-sm">
        <div className="flex flex-col gap-0.5">
          <dt className="font-medium">{t("detail.when")}</dt>
          <dd className="text-muted-foreground">{formatWhen(event, locale, t("allDay"))}</dd>
        </div>
        {event.location && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-medium">{t("detail.where")}</dt>
            <dd className="break-words text-muted-foreground">{event.location}</dd>
          </div>
        )}
        {safeLink && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-medium">{t("detail.link")}</dt>
            <dd>
              <a href={safeLink} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex max-w-full items-center gap-1.5 break-all text-primary underline-offset-4 hover:underline">
                <span>{t("detail.join")}</span>
                <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                <span className="sr-only">{t("detail.newTab")}</span>
              </a>
              <span className="mt-0.5 block text-xs break-all text-muted-foreground">{safeLink}</span>
            </dd>
          </div>
        )}
        {event.description && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-medium">{t("detail.notes")}</dt>
            <dd className="break-words whitespace-pre-wrap text-muted-foreground">{event.description}</dd>
          </div>
        )}
      </dl>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {tForm(`errors.${error}`)}
        </p>
      )}

      {confirming ? (
        <div role="group" aria-labelledby={`${titleId}-confirm`} className="flex flex-col gap-3 rounded-xl bg-destructive/10 p-3">
          <p id={`${titleId}-confirm`} className="text-sm font-medium text-destructive">
            {t("detail.confirmDelete")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" onClick={remove} disabled={pending}>
              {pending ? t("detail.deleting") : t("detail.confirmYes")}
            </Button>
            <Button ref={cancel} type="button" variant="outline" onClick={() => setConfirming(false)} disabled={pending}>
              {t("form.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => onEdit(event)}>
            <Pencil aria-hidden="true" />
            {t("detail.edit")}
          </Button>
          <Button ref={deleteButton} type="button" variant="destructive" onClick={() => setConfirming(true)}>
            <Trash2 aria-hidden="true" />
            {t("detail.delete")}
          </Button>
        </div>
      )}
    </div>
  );
}

function EventForm({
  state,
  heading,
  titleId,
  onClose,
  onDone,
}: {
  state: Extract<DialogState, { mode: "form" }>;
  heading: string;
  titleId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("Calendar");
  const tForm = useTranslations("Form");
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState(() => initialValues(state));
  const [errors, setErrors] = useState<Record<string, FieldError>>({});
  const [formError, setFormError] = useState<FormErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  const editing = state.event?.id;
  // Un cumpleaños es de todo el día: al elegir ese tipo se marca solo (se puede desmarcar).
  const set = (patch: Partial<Values>) => setValues((current) => withMovedEnd(current, patch.kind === "birthday" && current.kind !== "birthday" ? { allDay: true, ...patch } : patch));

  // Después de un error, el foco va al primer campo inválido.
  useEffect(() => {
    if (Object.keys(errors).length > 0) form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [errors]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const built = buildInput(values, editing);
    if ("errors" in built) return setErrors(built.errors);
    setErrors({});
    startTransition(async () => {
      try {
        const result = await saveEvent(built.input);
        if (result.status === "saved") {
          notify(t("form.saved"));
          onDone();
          return;
        }
        // El servidor nombra los instantes; en pantalla son fecha y hora.
        const { startsAt, endsAt, timezone, ...rest } = result.fieldErrors;
        setErrors({ ...rest, ...(startsAt && { startDate: startsAt }), ...(endsAt && { endDate: endsAt }) });
        setFormError(result.formError ?? (timezone ? "unknown" : null));
      } catch {
        // Sin conexión: se conserva lo escrito y se avisa en el formulario.
        setFormError("unknown");
      }
    });
  }

  return (
    <form ref={form} onSubmit={submit} noValidate className="flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <h2 id={titleId} className="min-w-0 flex-1 text-lg leading-snug font-semibold">
          {heading}
        </h2>
        <CloseButton onClose={onClose} />
      </div>

      <Field id={`${id}-title`} name="title" label={t("form.title")} required error={errors.title}>
        {(p) => <Input {...p} value={values.title} maxLength={120} data-autofocus autoComplete="off" onChange={(event) => set({ title: event.target.value })} />}
      </Field>

      <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
        <Field id={`${id}-kind`} name="kind" label={t("form.kind")} required>
          {(p) => (
            <NativeSelect {...p} value={values.kind} onChange={(event) => set({ kind: event.target.value as EventKind })}>
              {EVENT_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`kinds.${kind}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={values.allDay} onChange={(event) => set({ allDay: event.target.checked })} className="size-4 shrink-0 accent-primary" />
          {t("form.allDay")}
        </label>
      </div>

      <div className={cn("grid gap-3", values.allDay ? "grid-cols-1" : "grid-cols-[minmax(0,1fr)_8.75rem]")}>
        <Field id={`${id}-start-date`} name="startDate" label={t("form.startDate")} required error={errors.startDate}>
          {(p) => <Input {...p} type="date" className="px-2" value={values.startDate} onChange={(event) => set({ startDate: event.target.value })} />}
        </Field>
        {!values.allDay && (
          <Field id={`${id}-start-time`} name="startTime" label={t("form.startTime")} required error={errors.startTime}>
            {(p) => <Input {...p} type="time" className="px-2" value={values.startTime} onChange={(event) => set({ startTime: event.target.value })} />}
          </Field>
        )}
        <Field id={`${id}-end-date`} name="endDate" label={t("form.endDate")} required error={errors.endDate}>
          {(p) => <Input {...p} type="date" className="px-2" value={values.endDate} onChange={(event) => set({ endDate: event.target.value })} />}
        </Field>
        {!values.allDay && (
          <Field id={`${id}-end-time`} name="endTime" label={t("form.endTime")} required error={errors.endTime}>
            {(p) => <Input {...p} type="time" className="px-2" value={values.endTime} onChange={(event) => set({ endTime: event.target.value })} />}
          </Field>
        )}
      </div>

      <Field id={`${id}-location`} name="location" label={t("form.location")} error={errors.location}>
        {(p) => <Input {...p} value={values.location} maxLength={200} autoComplete="off" onChange={(event) => set({ location: event.target.value })} />}
      </Field>

      <Field id={`${id}-url`} name="meetingUrl" label={t("form.meetingUrl")} hint={t("form.meetingUrlHint")} error={errors.meetingUrl}>
        {(p) => <Input {...p} type="url" inputMode="url" value={values.meetingUrl} maxLength={500} autoComplete="off" onChange={(event) => set({ meetingUrl: event.target.value })} />}
      </Field>

      <Field id={`${id}-description`} name="description" label={t("form.description")} error={errors.description}>
        {(p) => <Textarea {...p} value={values.description} maxLength={2000} rows={3} onChange={(event) => set({ description: event.target.value })} />}
      </Field>

      {(formError || Object.keys(errors).length > 0) && (
        <p role="alert" className="text-sm text-destructive">
          {formError ? tForm(`errors.${formError}`) : tForm("errors.fix_fields")}
        </p>
      )}

      {/* El pie queda a la vista aunque el formulario no entre en la pantalla (celular con poca altura). */}
      <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap justify-end gap-2 border-t border-border bg-card px-5 py-3 sm:-mx-6 sm:-mb-6 sm:px-6">
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
          {t("form.cancel")}
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? t("form.saving") : t("form.save")}
        </Button>
      </div>
    </form>
  );
}
