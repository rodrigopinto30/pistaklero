"use client";

import { CalendarPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useRef, useState, useTransition } from "react";
import { scheduleMeeting } from "@/app/[locale]/calendar/invitation-actions";
import { dateBounds, toLocal, timeOf } from "@/components/calendar/form-utils";
import { DialogCloseButton, ModalDialog } from "@/components/calendar/modal-dialog";
import { Field } from "@/components/forms/field";
import { notify } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useRouter } from "@/i18n/navigation";
import { localDayKey, parseDayKey } from "@/lib/calendar/dates";
import type { FieldError, FormErrorCode } from "@/lib/forms";

const DURATIONS = [10, 15, 30, 45, 60, 90, 120] as const;

type Values = {
  title: string;
  date: string;
  time: string;
  duration: string;
  meetingUrl: string;
  location: string;
  message: string;
  description: string;
};

/** Mañana a las 10:00 (hora de este navegador), una hora de reunión. */
function initialValues(title: string): Values {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(10, 0, 0, 0);
  return { title: title.slice(0, 120), date: localDayKey(tomorrow), time: timeOf(tomorrow), duration: "60", meetingUrl: "", location: "", message: "", description: "" };
}

/**
 * El botón «Agendar reunión» de cada postulante activo y su ventana. La persona recibe una invitación (ve su fecha, lugar
 * y mensaje, y el enlace recién cuando acepta); las notas privadas son solo de la empresa.
 */
export function ScheduleMeeting({ applicationId, candidateName, jobTitle }: { applicationId: string; candidateName: string; jobTitle: string }) {
  const t = useTranslations("Applicants.meeting");
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <CalendarPlus aria-hidden="true" />
        {t("button")}
        <span className="sr-only"> {t("with", { name: candidateName })}</span>
      </Button>
      <ModalDialog open={open} onClose={() => setOpen(false)} labelledBy={`${id}-title`}>
        {open && <MeetingForm applicationId={applicationId} candidateName={candidateName} jobTitle={jobTitle} titleId={`${id}-title`} onClose={() => setOpen(false)} />}
      </ModalDialog>
    </>
  );
}

function MeetingForm({
  applicationId,
  candidateName,
  jobTitle,
  titleId,
  onClose,
}: {
  applicationId: string;
  candidateName: string;
  jobTitle: string;
  titleId: string;
  onClose: () => void;
}) {
  const t = useTranslations("Applicants.meeting");
  const tForm = useTranslations("Form");
  const router = useRouter();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState(() => initialValues(t("defaultTitle", { job: jobTitle })));
  const [errors, setErrors] = useState<Record<string, FieldError>>({});
  const [formError, setFormError] = useState<FormErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  const [bounds] = useState(dateBounds);
  const set = (patch: Partial<Values>) => setValues((current) => ({ ...current, ...patch }));

  // Después de un error, el foco va al primer campo inválido.
  useEffect(() => {
    if (Object.keys(errors).length > 0) form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [errors]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const found: Record<string, FieldError> = {};
    if (!values.title.trim()) found.title = { code: "required" };
    const start = toLocal(values.date, values.time);
    if (!parseDayKey(values.date)) found.date = { code: "required" };
    else if (!start) found.time = { code: "required" };
    else if (start.getTime() <= Date.now()) found[values.date === bounds.min ? "time" : "date"] = { code: "meeting_past" };
    if (Object.keys(found).length > 0 || !start) return setErrors(found);
    setErrors({});

    startTransition(async () => {
      try {
        const result = await scheduleMeeting({
          applicationId,
          title: values.title,
          description: values.description,
          location: values.location,
          meetingUrl: values.meetingUrl,
          startsAt: start.toISOString(),
          endsAt: new Date(start.getTime() + Number(values.duration) * 60_000).toISOString(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          message: values.message,
        });
        if (result.status === "scheduled") {
          notify(t("scheduled", { name: candidateName }));
          onClose();
          router.refresh();
          return;
        }
        // El servidor nombra los instantes; en pantalla son fecha, hora y duración.
        const { startsAt, endsAt, timezone, ...rest } = result.fieldErrors;
        // Si el día elegido es hoy, lo que ya pasó es la hora.
        setErrors({ ...rest, ...(startsAt && { [startsAt.code === "meeting_past" && values.date === bounds.min ? "time" : "date"]: startsAt }), ...(endsAt && { duration: endsAt }) });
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
        <h2 id={titleId} className="min-w-0 flex-1 text-lg leading-snug font-semibold break-words">
          {t("title", { name: candidateName })}
        </h2>
        <DialogCloseButton onClose={onClose} />
      </div>
      <p className="text-sm text-muted-foreground">{t("intro", { name: candidateName })}</p>

      <Field id={`${id}-title`} name="title" label={t("fields.title")} required error={errors.title}>
        {(p) => <Input {...p} value={values.title} maxLength={120} data-autofocus autoComplete="off" onChange={(event) => set({ title: event.target.value })} />}
      </Field>

      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-[minmax(0,1fr)_8.75rem]">
        <Field id={`${id}-date`} name="date" label={t("fields.date")} required error={errors.date}>
          {(p) => <Input {...p} type="date" className="px-2" min={bounds.min} max={bounds.max} value={values.date} onChange={(event) => set({ date: event.target.value })} />}
        </Field>
        <Field id={`${id}-time`} name="time" label={t("fields.time")} required error={errors.time}>
          {(p) => <Input {...p} type="time" className="px-2" value={values.time} onChange={(event) => set({ time: event.target.value })} />}
        </Field>
      </div>

      <Field id={`${id}-duration`} name="duration" label={t("fields.duration")} required error={errors.duration}>
        {(p) => (
          <NativeSelect {...p} value={values.duration} onChange={(event) => set({ duration: event.target.value })}>
            {DURATIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {t("fields.durationOption", { minutes })}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>

      <Field id={`${id}-url`} name="meetingUrl" label={t("fields.meetingUrl")} hint={t("fields.meetingUrlHint", { name: candidateName })} error={errors.meetingUrl}>
        {(p) => <Input {...p} type="url" inputMode="url" value={values.meetingUrl} maxLength={500} autoComplete="off" onChange={(event) => set({ meetingUrl: event.target.value })} />}
      </Field>

      <Field id={`${id}-location`} name="location" label={t("fields.location")} error={errors.location}>
        {(p) => <Input {...p} value={values.location} maxLength={200} autoComplete="off" onChange={(event) => set({ location: event.target.value })} />}
      </Field>

      <Field id={`${id}-message`} name="message" label={t("fields.message", { name: candidateName })} hint={t("fields.messageHint", { name: candidateName })} error={errors.message}>
        {(p) => <Textarea {...p} value={values.message} maxLength={500} rows={3} onChange={(event) => set({ message: event.target.value })} />}
      </Field>

      <Field id={`${id}-notes`} name="description" label={t("fields.notes")} hint={t("fields.notesHint", { name: candidateName })} error={errors.description}>
        {(p) => <Textarea {...p} value={values.description} maxLength={2000} rows={2} onChange={(event) => set({ description: event.target.value })} />}
      </Field>

      {(formError || Object.keys(errors).length > 0) && (
        <p role="alert" className="text-sm text-destructive">
          {formError === "limit_reached" ? t("errors.limit") : formError ? tForm(`errors.${formError}`) : tForm("errors.fix_fields")}
        </p>
      )}

      {/* El pie queda a la vista aunque el formulario no entre en la pantalla (celular con poca altura). */}
      <div className="sticky bottom-0 -mx-5 -mb-5 grid grid-cols-2 gap-2 border-t border-border bg-card px-5 py-3 sm:-mx-6 sm:-mb-6 sm:flex sm:flex-wrap sm:justify-end sm:px-6">
        <Button type="button" variant="outline" className="max-[359px]:px-2 max-[359px]:text-[13px]" onClick={onClose} disabled={pending}>
          {t("cancel")}
        </Button>
        <Button type="submit" className="max-[359px]:px-2 max-[359px]:text-[13px]" disabled={pending}>
          {pending ? t("sending") : t("submit")}
        </Button>
      </div>
    </form>
  );
}
