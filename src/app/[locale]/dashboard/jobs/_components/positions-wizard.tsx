"use client";

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef } from "react";
import { recoverFromFailure } from "@/components/forms/keep-on-failure";
import { Button } from "@/components/ui/button";
import type { PostingPrefill } from "@/lib/job-import/normalize";
import type { Option } from "@/lib/search-options";
import { requirementsFromForm } from "@/lib/validation/job";
import { checkJobPosition, type CreateJobsState, createJobsFromPositions } from "../import-actions";
import { JobFields } from "./job-form";
import { type ConfirmContext, PositionsDialog } from "./positions-dialog";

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
    flexibleHours: data.get("flexibleHours") === "on" ? "on" : "",
    countries: data.getAll("countries").map(String).join(","),
    regions: data.getAll("regions").map(String).join(","),
    requirements: JSON.stringify(requirementsFromForm(data)),
  };
}

/** Las varias posiciones de una oferta de empresa: al final, publicarlas o guardarlas como borradores. */
export function PositionsWizard({
  locale,
  positions,
  countries,
  timezones,
  onClose,
}: {
  locale: string;
  positions: PostingPrefill[];
  countries: Option[];
  timezones: Option[];
  onClose: () => void;
}) {
  const t = useTranslations("JobImport.wizard");
  const tJobs = useTranslations("Jobs");
  return (
    <PositionsDialog
      positions={positions}
      intro={t("intro")}
      fields={({ prefix, values, errors }) => <JobFields prefix={prefix} v={(name) => values[name] ?? ""} errors={errors} countries={countries} timezones={timezones} />}
      readValues={valuesFrom}
      check={checkJobPosition}
      summary={(values) => `${tJobs(`seniorityOptions.${values.seniority as "junior"}`)} · ${tJobs(`workModeOptions.${values.workMode as "remote"}`)}`}
      question={{ title: (count) => t("question", { count }), hint: (count) => t("questionHint", { count }) }}
      confirm={(context) => <CreateJobs locale={locale} context={context} />}
      onClose={onClose}
    />
  );
}

// Sin respuesta (sin red, corte, error del servidor) la excepción haría salir la pantalla de error de Next: se perderían
// todas las posiciones generadas. Se las deja en pantalla. Pero acá no se sabe si el servidor llegó a crearlas (la
// respuesta pudo perderse después) y reintentar las duplicaría: el aviso manda a mirar «Mis ofertas» antes de probar.
const createKeepingPositions = recoverFromFailure<CreateJobsState>(createJobsFromPositions, () => ({ status: "error", code: "unconfirmed", run: Date.now() }));

function CreateJobs({ locale, context }: { locale: string; context: ConfirmContext }) {
  const t = useTranslations("JobImport.wizard");
  const [created, createAction, creating] = useActionState<CreateJobsState, FormData>(createKeepingPositions, { status: "idle" });
  const count = context.included.length;
  // Los botones se deshabilitaron mientras se enviaba: si falla, el foco va al aviso y no se pierde en el diálogo.
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (created.status === "error") note.current?.focus();
  }, [created]);
  return (
    <form action={createAction} className="flex flex-col items-end gap-2">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="payload" value={JSON.stringify(context.included.map((item) => item.values))} />
      {created.status === "error" && (
        <p key={created.run} ref={note} role="alert" tabIndex={-1} className="text-sm text-destructive focus:outline-none">
          {created.code === "unconfirmed" ? t("unconfirmed") : t("failed")}
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button type="submit" name="intent" value="draft" variant="outline" disabled={creating || count === 0}>
          {t("saveDrafts")}
        </Button>
        <Button type="submit" name="intent" value="publish" disabled={creating || count === 0} aria-busy={creating || undefined}>
          {creating && <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />}
          {t("publish", { count })}
        </Button>
      </div>
    </form>
  );
}
