"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { AREAS, type Area, MAX_AREAS } from "@/lib/areas";
import { idleState } from "@/lib/forms";
import { saveAreas } from "../actions";

/** Área de trabajo: hasta 3 (al llegar al tope, las demás quedan deshabilitadas). */
export function AreasForm({ saved }: { saved: Area[] }) {
  const t = useTranslations("Profile.areas");
  const tAreas = useTranslations("Areas");
  const [state, action] = useActionState(saveAreas, idleState);
  const [chosen, setChosen] = useState<string[]>(saved);
  const invalid = state.status === "error" && Boolean(state.fieldErrors.areas);

  return (
    <form action={action} className="flex flex-col gap-4">
      <fieldset aria-describedby={invalid ? "areas-hint areas-error" : "areas-hint"} className="flex flex-col gap-2">
        <legend className="sr-only">{t("title")}</legend>
        <p id="areas-hint" className="text-sm text-muted-foreground">
          {t("hint", { max: MAX_AREAS })}
        </p>
        {AREAS.map((area) => {
          const checked = chosen.includes(area);
          return (
            <label
              key={area}
              className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg bg-secondary px-3 py-2 text-sm has-checked:bg-primary/10 has-checked:text-primary has-disabled:cursor-not-allowed has-disabled:opacity-55"
            >
              <input
                type="checkbox"
                name="areas"
                value={area}
                checked={checked}
                disabled={!checked && chosen.length >= MAX_AREAS}
                onChange={(event) => setChosen((list) => (event.target.checked ? [...list, area] : list.filter((a) => a !== area)))}
                className="size-4 shrink-0 accent-primary"
              />
              {tAreas(area)}
            </label>
          );
        })}
        {invalid && (
          <p id="areas-error" className="text-sm text-destructive">
            {t("error", { max: MAX_AREAS })}
          </p>
        )}
      </fieldset>
      <SubmitButton />
      <FormMessage state={state} />
    </form>
  );
}
