import { ShieldCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Barra de moderación: solo la ve el admin, arriba de una oferta, publicación, empresa o perfil.
 * Muestra el estado (si está oculta o suspendida) y las acciones: ocultar, borrar, suspender.
 * El admin modera, no edita lo que escribió otra persona. Solo las ofertas que él mismo importó se pueden editar (el botón «Editar» va aparte, en esa barra).
 */
export async function ModerationBar({ status, children, className }: { status?: string | null; children: ReactNode; className?: string }) {
  const t = await getTranslations("Moderation");
  return (
    <section
      aria-label={t("label")}
      className={cn("flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-warn/60 bg-warn/8 p-4", className)}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck aria-hidden="true" className="size-4 text-warn" />
          {t("title")}
        </p>
        <p className="text-sm text-muted-foreground">{status ?? t("onlyAdmins")}</p>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </section>
  );
}
