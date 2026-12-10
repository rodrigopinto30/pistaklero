"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { usePendingTab } from "./job-tab-loading";

type Tab = "summary" | "applicants" | "edit";

// La pestaña sale de la URL (en los dos idiomas): /panel/ofertas/:id/postulantes, /dashboard/jobs/:id/edit…
function currentTab(pathname: string): Tab {
  if (/\/(postulantes|applicants)\/?$/.test(pathname)) return "applicants";
  if (/\/(editar|edit)\/?$/.test(pathname)) return "edit";
  return "summary";
}

/**
 * Resumen · Postulantes · Editar. Vive en el layout de la oferta: al cambiar de pestaña no se vuelve a
 * dibujar, así que no salta nada; la actual se marca con aria-current y una línea abajo. La línea pasa
 * enseguida a la pestaña elegida, aunque la página todavía esté llegando.
 */
export function JobTabs({ jobId }: { jobId: string }) {
  const t = useTranslations("MyJobs");
  const current = currentTab(usePathname());
  const pending = usePendingTab();
  const marked = pending ? currentTab(pending) : current;
  const params = { id: jobId };
  const tabs = [
    { key: "summary", href: { pathname: "/dashboard/jobs/[id]" as const, params } },
    { key: "applicants", href: { pathname: "/dashboard/jobs/[id]/applicants" as const, params } },
    { key: "edit", href: { pathname: "/dashboard/jobs/[id]/edit" as const, params } },
  ] as const;

  return (
    <nav aria-label={t("tabsLabel")} className="-mx-4 overflow-x-auto px-4">
      <ul className="flex w-max min-w-full gap-1 border-b border-border">
        {tabs.map((tab) => (
          <li key={tab.key}>
            <Link
              href={tab.href}
              aria-current={current === tab.key ? "page" : undefined}
              className={cn(
                "relative inline-flex min-h-11 items-center px-4 text-sm font-medium transition-colors",
                marked === tab.key ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                "after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground after:opacity-0",
                marked === tab.key && "after:opacity-100"
              )}
            >
              {t(`tabs.${tab.key}`)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
