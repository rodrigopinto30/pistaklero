import { EyeOff, Trash2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ModerationBar } from "@/components/admin/moderation-bar";
import { ConfirmButton } from "@/components/confirm-button";
import { Button } from "@/components/ui/button";
import { deleteJob, setJobHidden } from "@/lib/admin/actions";

/** Lo que el admin puede hacer con cualquier oferta: ocultarla (o volver a publicarla) y borrarla. */
export async function JobModeration({ job, locale, className }: { job: { id: string; title: string; status: string }; locale: string; className?: string }) {
  const t = await getTranslations("Moderation");
  const hidden = job.status === "hidden";
  return (
    <ModerationBar status={hidden ? t("jobHidden") : null} className={className}>
      {job.status !== "draft" && (
        <form action={setJobHidden}>
          <input type="hidden" name="jobId" value={job.id} />
          <input type="hidden" name="hidden" value={String(!hidden)} />
          {hidden ? (
            <Button type="submit" variant="secondary">
              {t("restore")}
            </Button>
          ) : (
            <ConfirmButton variant="outline" title={t("hideJob.title", { title: job.title })} description={t("hideJob.description")} confirmLabel={t("hideConfirm")}>
              <EyeOff aria-hidden="true" />
              {t("hide")}
            </ConfirmButton>
          )}
        </form>
      )}
      <form action={deleteJob}>
        <input type="hidden" name="jobId" value={job.id} />
        <input type="hidden" name="locale" value={locale} />
        <ConfirmButton title={t("deleteJob.title", { title: job.title })} description={t("deleteJob.description")} confirmLabel={t("deleteConfirm")}>
          <Trash2 aria-hidden="true" />
          {t("delete")}
        </ConfirmButton>
      </form>
    </ModerationBar>
  );
}
