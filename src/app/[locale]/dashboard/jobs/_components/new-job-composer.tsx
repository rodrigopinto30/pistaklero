"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PostingPrefill } from "@/lib/job-import/normalize";
import type { Option } from "@/lib/search-options";
import { JobForm, type JobFormValues } from "./job-form";
import { JobImport } from "./job-import";

/**
 * "Publicar una oferta": primero, crearla desde una imagen o un texto; después, las plantillas
 * (children) y el formulario. Lo leído completa el formulario (se rearma con la key).
 */
export function NewJobComposer({
  locale,
  countries,
  timezones,
  saved,
  formKey,
  importEnabled,
  children,
}: {
  locale: string;
  countries: Option[];
  timezones: Option[];
  saved: JobFormValues;
  formKey: string;
  importEnabled: boolean;
  children: React.ReactNode;
}) {
  const [filled, setFilled] = useState<{ key: number; values: JobFormValues } | null>(null);
  // Next guarda la página al navegar y la muestra igual al volver: entonces la sección de importar se
  // arma de nuevo, así no quedan el texto pegado ni la imagen elegida. (En desarrollo React también
  // desmonta y vuelve a montar al instante para probar los efectos: eso no cuenta como una vuelta.)
  const [visit, setVisit] = useState(0);
  const hiddenAt = useRef<number | null>(null);
  useEffect(() => {
    if (hiddenAt.current !== null && performance.now() - hiddenAt.current > 100) {
      setVisit((n) => n + 1);
    }
    hiddenAt.current = null;
    return () => {
      hiddenAt.current = performance.now();
    };
  }, []);
  const onFill = useCallback((prefill: PostingPrefill) => setFilled({ key: Date.now(), values: prefill.values }), []);

  return (
    <>
      {importEnabled && <JobImport key={visit} locale={locale} countries={countries} timezones={timezones} onFill={onFill} />}
      {children}
      <div id="job-form" tabIndex={-1} className="scroll-mt-44 focus:outline-none">
        <JobForm
          key={filled ? `import-${filled.key}` : formKey}
          locale={locale}
          mode="draft"
          countries={countries}
          timezones={timezones}
          saved={filled ? { ...saved, ...filled.values } : saved}
        />
      </div>
    </>
  );
}
