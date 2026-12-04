"use client";

import { useCallback, useState } from "react";
import type { PostingPrefill } from "@/lib/job-import/normalize";
import { JobForm, type JobFormValues } from "./job-form";
import { JobImport } from "./job-import";

/**
 * "Publicar una oferta": primero, crearla desde una imagen o un texto; después, las plantillas
 * (children) y el formulario. Lo leído completa el formulario (se rearma con la key).
 */
export function NewJobComposer({
  locale,
  countries,
  saved,
  formKey,
  importEnabled,
  children,
}: {
  locale: string;
  countries: { code: string; name: string }[];
  saved: JobFormValues;
  formKey: string;
  importEnabled: boolean;
  children: React.ReactNode;
}) {
  const [filled, setFilled] = useState<{ key: number; values: JobFormValues } | null>(null);
  const onFill = useCallback((prefill: PostingPrefill) => setFilled({ key: Date.now(), values: prefill.values }), []);

  return (
    <>
      {importEnabled && <JobImport locale={locale} onFill={onFill} />}
      {children}
      <div id="job-form" tabIndex={-1} className="scroll-mt-44 focus:outline-none">
        <JobForm
          key={filled ? `import-${filled.key}` : formKey}
          locale={locale}
          mode="draft"
          countries={countries}
          saved={filled ? { ...saved, ...filled.values } : saved}
        />
      </div>
    </>
  );
}
