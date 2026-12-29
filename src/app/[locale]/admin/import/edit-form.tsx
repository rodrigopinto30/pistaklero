"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormMessage, useFocusFirstError, valueOf } from "@/components/forms/field";
import { useFormChanged } from "@/components/forms/use-form-changed";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/tip";
import { errorState, type FormState, formValues, idleState } from "@/lib/forms";
import { saveImportedJob } from "./actions";
import { ImportFields, type Option } from "./import-fields";

/**
 * Si el pedido ni llega (sin red, corte, error del servidor), la excepción tiraría la pantalla de error de Next y se
 * perdería lo escrito: se devuelve como un error común, con los campos como estaban.
 */
async function save(previous: FormState, formData: FormData): Promise<FormState> {
  try {
    return await saveImportedJob(previous, formData);
  } catch {
    return errorState(formValues(formData), {}, "unknown");
  }
}

/**
 * Editar una oferta importada a mano: los mismos campos que al importarla, con lo guardado. "Guardar cambios"
 * se activa recién cuando algo cambió (como al editar una oferta de una empresa).
 */
export function ImportedJobForm({ jobId, saved, countries }: { jobId: string; saved: Record<string, string>; countries: Option[] }) {
  const t = useTranslations("Jobs");
  const tForm = useTranslations("Form");
  const [state, action, pending] = useActionState(save, idleState);
  const { button, changed } = useFormChanged(true);
  const formRef = useFocusFirstError(state);
  const errors = state.status === "error" ? state.fieldErrors : {};
  // Tras un error no se guardó nada: el botón sigue activo aunque el formulario ya muestre lo enviado.
  const canSave = changed || state.status === "error";

  return (
    <form ref={formRef} action={action} noValidate className="flex flex-col gap-6">
      <input type="hidden" name="jobId" value={jobId} />
      <ImportFields prefix="edit" v={(name) => valueOf(state, name, saved[name] ?? "")} errors={errors} countries={countries} />
      <FormMessage state={state} success="jobSaved" />
      <div className="flex flex-wrap gap-2">
        <Tip label={canSave ? null : tForm("noChanges")}>
          <Button
            ref={button}
            type="submit"
            disabled={pending}
            aria-disabled={!canSave || undefined}
            onClick={(event) => {
              if (!canSave) event.preventDefault();
            }}
            className={canSave ? undefined : "cursor-not-allowed opacity-50"}
          >
            {t("saveChanges")}
          </Button>
        </Tip>
      </div>
    </form>
  );
}
