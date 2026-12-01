import { Ban } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ModerationBar } from "@/components/admin/moderation-bar";
import { ConfirmButton } from "@/components/confirm-button";
import { Button } from "@/components/ui/button";
import { setUserSuspended } from "@/lib/admin/actions";

/** Lo que el admin puede hacer con una cuenta desde su perfil: suspenderla (no puede ingresar) o reactivarla. */
export async function AccountModeration({ account, className }: { account: { id: string; name: string; suspended: boolean }; className?: string }) {
  const t = await getTranslations("Moderation");
  return (
    <ModerationBar status={account.suspended ? t("userSuspended") : null} className={className}>
      <form action={setUserSuspended}>
        <input type="hidden" name="userId" value={account.id} />
        <input type="hidden" name="suspended" value={String(!account.suspended)} />
        {account.suspended ? (
          <Button type="submit" variant="secondary">
            {t("reactivate")}
          </Button>
        ) : (
          <ConfirmButton title={t("suspendUser.title", { name: account.name })} description={t("suspendUser.description")} confirmLabel={t("suspendConfirm")}>
            <Ban aria-hidden="true" />
            {t("suspend")}
          </ConfirmButton>
        )}
      </form>
    </ModerationBar>
  );
}
