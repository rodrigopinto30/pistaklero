"use client";

import { useTranslations } from "next-intl";
import { useActionState, useRef, useState } from "react";
import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useKeepOnReset } from "@/components/forms/use-keep-on-reset";
import { NativeSelect } from "@/components/ui/native-select";
import { AREAS, type Area } from "@/lib/areas";
import { idleState } from "@/lib/forms";
import { saveAreas } from "../actions";

/** Área de trabajo: una sola. Controlado: tras un error, React vacía el formulario y se perdería. */
export function AreasForm({ saved }: { saved: Area | null }) {
  const t = useTranslations("Profile.areas");
  const tAreas = useTranslations("Areas");
  const [state, action] = useActionState(saveAreas, idleState);
  const [area, setArea] = useState<string>(saved ?? "");
  const select = useRef<HTMLSelectElement>(null);
  useKeepOnReset(select, area);
  const invalid = state.status === "error" && Boolean(state.fieldErrors.areas);

  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor="profile-area" className="sr-only">
          {t("title")}
        </label>
        <p id="profile-area-hint" className="text-sm text-muted-foreground">
          {t("hint")}
        </p>
        <NativeSelect
          ref={select}
          id="profile-area"
          name="areas"
          required
          value={area}
          onChange={(event) => setArea(event.target.value)}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? "profile-area-hint profile-area-error" : "profile-area-hint"}
        >
          <option value="">{t("placeholder")}</option>
          {AREAS.map((option) => (
            <option key={option} value={option}>
              {tAreas(option)}
            </option>
          ))}
        </NativeSelect>
        {invalid && (
          <p id="profile-area-error" className="text-sm text-destructive">
            {t("error")}
          </p>
        )}
      </div>
      <SubmitButton />
      <FormMessage state={state} />
    </form>
  );
}
