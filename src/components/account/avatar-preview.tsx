"use client";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * "Así se va a ver": la foto elegida (todavía sin guardar) en tamaño real donde más aparece, además
 * del círculo grande del perfil (que ya muestra el selector). Las imágenes son decorativas: el texto de cada muestra dice qué es.
 */
export function AvatarPreview({ url, name }: { url: string; name: string }) {
  const t = useTranslations("Person.avatar");
  const photo = (size: string) => (
    // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:), sin guardar.
    <img src={url} alt="" className={`${size} shrink-0 rounded-full bg-muted object-cover`} />
  );

  return (
    <figure className="flex flex-col gap-3 rounded-xl bg-muted/60 p-4">
      <figcaption className="text-sm font-medium">{t("previewTitle")}</figcaption>
      <div className="flex flex-wrap items-end gap-6">
        <div className="flex flex-col gap-2">
          <span className="text-xs text-muted-foreground">{t("previewPosts")}</span>
          <div className="flex items-center gap-2.5 rounded-xl bg-card px-3 py-2 shadow-soft">
            {photo("size-8")}
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-medium">{name || t("previewName")}</span>
              <span className="truncate text-xs text-muted-foreground">{t("previewNow")}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-xs text-muted-foreground">{t("previewMenu")}</span>
          <span className="inline-flex items-center gap-1 self-start rounded-full bg-card py-1 pr-2 pl-1 shadow-soft">
            {photo("size-8")}
            <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
          </span>
        </div>
      </div>
    </figure>
  );
}
