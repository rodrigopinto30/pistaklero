import { EyeOff, Trash2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ModerationBar } from "@/components/admin/moderation-bar";
import { ConfirmButton } from "@/components/confirm-button";
import { Button } from "@/components/ui/button";
import { hidePost } from "@/lib/admin/actions";
import { plainInline } from "@/lib/editor/text";
import { deletePost, restorePost } from "@/lib/posts/actions";

/** Lo que el admin puede hacer con cualquier publicación: ocultarla (o volver a publicarla) y borrarla. */
export async function PostModeration({ post, locale }: { post: { id: string; title: string; status: string }; locale: string }) {
  const t = await getTranslations("Moderation");
  const tConfirm = await getTranslations("Confirm");
  const title = plainInline(post.title);
  const hidden = post.status === "hidden";
  return (
    <ModerationBar status={hidden ? t("postHidden") : null}>
      {hidden ? (
        <form action={restorePost}>
          <input type="hidden" name="id" value={post.id} />
          <Button type="submit" variant="secondary">
            {t("restore")}
          </Button>
        </form>
      ) : (
        <form action={hidePost}>
          <input type="hidden" name="id" value={post.id} />
          <ConfirmButton variant="outline" title={t("hidePost.title", { title })} description={t("hidePost.description")} confirmLabel={t("hideConfirm")}>
            <EyeOff aria-hidden="true" />
            {t("hide")}
          </ConfirmButton>
        </form>
      )}
      <form action={deletePost}>
        <input type="hidden" name="id" value={post.id} />
        <input type="hidden" name="locale" value={locale} />
        <ConfirmButton title={tConfirm("adminDeletePost.title", { title })} description={tConfirm("adminDeletePost.description")} confirmLabel={tConfirm("delete")}>
          <Trash2 aria-hidden="true" />
          {t("delete")}
        </ConfirmButton>
      </form>
    </ModerationBar>
  );
}
