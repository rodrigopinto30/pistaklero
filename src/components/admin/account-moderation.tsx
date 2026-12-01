import { Ban, Trash2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ModerationBar } from "@/components/admin/moderation-bar";
import { ConfirmButton } from "@/components/confirm-button";
import { Button } from "@/components/ui/button";
import { deleteUserAccount, setUserSuspended } from "@/lib/admin/actions";

/** Lo que el admin puede hacer con una cuenta desde su perfil: suspenderla (o reactivarla) y borrarla. */
export async function AccountModeration({ account, locale, className }: { account: { id: string; name: string; suspended: boolean }; locale: string; className?: string }) {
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
      <form action={deleteUserAccount}>
        <input type="hidden" name="userId" value={account.id} />
        <input type="hidden" name="locale" value={locale} />
        <ConfirmButton title={t("deleteUser.title", { name: account.name })} description={t("deleteUser.description")} confirmLabel={t("deleteConfirm")}>
          <Trash2 aria-hidden="true" />
          {t("deleteAccount")}
        </ConfirmButton>
      </form>
    </ModerationBar>
  );
}
