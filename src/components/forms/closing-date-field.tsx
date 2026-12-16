"use client";

import { useTranslations } from "next-intl";
import { DateField } from "@/components/forms/date-field";
import { Field } from "@/components/forms/field";
import type { FieldError } from "@/lib/forms";
import { today } from "@/lib/jobs/closing-date";

/** Cuándo se cierra una oferta: opcional, con calendario y de hoy en adelante. */
export function ClosingDateField({ id, defaultValue, error }: { id: string; defaultValue: string; error?: FieldError }) {
  const t = useTranslations("Jobs");
  return (
    <Field id={id} name="validThrough" label={t("closingDate")} hint={t("closingDateHint")} error={error}>
      {(p) => <DateField {...p} defaultValue={defaultValue} min={today()} clearable />}
    </Field>
  );
}
