"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { grantAdmin, type GrantAdminState } from "@/lib/admin/actions";

/** "Nombrar admin": el email de una cuenta nueva. El resultado (o el error) se anuncia en el estado. */
export function GrantAdminForm() {
  const t = useTranslations("Admin.admins");
  const [state, action] = useActionState<GrantAdminState, FormData>(grantAdmin, { status: "idle" });

  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-2">
        <Label htmlFor="grant-admin">{t("grantLabel")}</Label>
        <Input id="grant-admin" name="email" type="email" required autoComplete="off" className="w-72" aria-describedby="grant-admin-hint grant-admin-status" />
      </div>
      <SubmitButton label={t("grant")} variant="secondary" />
      <p id="grant-admin-hint" className="w-full text-sm text-muted-foreground">
        {t("grantHint")}
      </p>
      <p id="grant-admin-status" role="status" className="w-full text-sm empty:hidden">
        {state.status === "done" && <span className="text-primary">{t("granted", { email: state.email })}</span>}
        {state.status === "error" && <span className="text-destructive">{t(`errors.${state.code}`)}</span>}
      </p>
    </form>
  );
}
