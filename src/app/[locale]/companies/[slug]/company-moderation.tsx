import { Ban } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ModerationBar } from "@/components/admin/moderation-bar";
import { ConfirmButton } from "@/components/confirm-button";
import { Button } from "@/components/ui/button";
import { setCompanyStatus } from "@/lib/admin/actions";

/** Lo que el admin puede hacer con una empresa: suspenderla (su página y sus ofertas dejan de verse) o reactivarla. */
export async function CompanyModeration({ company }: { company: { id: string; name: string; status: string } }) {
  const t = await getTranslations("Moderation");
  const suspended = company.status === "suspended";
  return (
    <ModerationBar status={suspended ? t("companySuspended") : null}>
      <form action={setCompanyStatus}>
        <input type="hidden" name="companyId" value={company.id} />
        <input type="hidden" name="status" value={suspended ? "active" : "suspended"} />
        {suspended ? (
          <Button type="submit" variant="secondary">
            {t("reactivate")}
          </Button>
        ) : (
          <ConfirmButton title={t("suspendCompany.title", { company: company.name })} description={t("suspendCompany.description")} confirmLabel={t("suspendConfirm")}>
            <Ban aria-hidden="true" />
            {t("suspend")}
          </ConfirmButton>
        )}
      </form>
    </ModerationBar>
  );
}
