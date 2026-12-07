import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { BackLink } from "@/components/back-link";
import { getCurrentUser, isActiveAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { getPathname, Link, redirect } from "@/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Admin.history");
  return { title: t("metaTitle"), robots: { index: false } };
}

const PAGE = 50;

/** Filtros: en la URL en castellano (?tipo=ofertas), en la base el tipo de lo moderado. */
const TYPES = { ofertas: "job", publicaciones: "post", empresas: "company", cuentas: "user" } as const;
type TypeParam = keyof typeof TYPES;

/** Las acciones con texto propio (en los mensajes, con "_" en lugar de "."). */
const ACTIONS = [
  "report_dismiss",
  "report_hide_job",
  "job_hidden",
  "job_restored",
  "job_deleted",
  "post_hidden",
  "post_restored",
  "post_deleted",
  "company_suspended",
  "company_active",
  "company_transferred",
  "company_imported",
  "user_suspended",
  "user_restored",
  "user_deleted",
  "message_report_dismissed",
  "admin_granted",
  "import_source_created",
  "import_source_paused",
  "import_source_resumed"
] as const;
type ActionKey = (typeof ACTIONS)[number];
const actionKey = (action: string) => {
  const key = action.replace(".", "_");
  return (ACTIONS as readonly string[]).includes(key) ? (key as ActionKey) : null;
};

type Entry = { action: string; target_type: string | null; target_label: string | null; target_slug: string | null };

/** El enlace a lo moderado, si todavía existe (lo borrado se nombra sin enlace). */
function targetHref(entry: Entry) {
  const slug = entry.target_slug;
  if (!slug) return null;
  switch (entry.target_type) {
    case "job":
      return { pathname: "/jobs/[slug]" as const, params: { slug } };
    case "post":
      return { pathname: "/posts/[slug]" as const, params: { slug } };
    case "company":
    case "import_source":
      return { pathname: "/companies/[slug]" as const, params: { slug } };
    case "user":
      return { pathname: "/p/[slug]" as const, params: { slug } };
    default:
      return null;
  }
}

/** Historial de moderación: quién hizo qué y cuándo (ocultar, borrar, suspender, nombrar admins…). */
export default async function ModerationHistoryPage({ searchParams }: PageProps<"/[locale]/admin/history">) {
  const locale = await getLocale();
  if (!(await getCurrentUser())) {
    redirect({ href: { pathname: "/sign-in", query: { next: getPathname({ locale, href: "/admin/history" }) } }, locale });
  }
  if (!(await isActiveAdmin())) redirect({ href: "/", locale });

  const t = await getTranslations("Admin.history");
  const format = await getFormatter();
  const params = await searchParams;
  const type = typeof params.tipo === "string" && params.tipo in TYPES ? (params.tipo as TypeParam) : null;
  const before = typeof params.antes === "string" && /^\d{1,18}$/.test(params.antes) ? Number(params.antes) : null;

  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_moderation_log", { p_type: type ? TYPES[type] : undefined, p_before: before ?? undefined, p_limit: PAGE });
  const entries = data ?? [];
  const filters: (TypeParam | null)[] = [null, ...(Object.keys(TYPES) as TypeParam[])];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-col gap-1">
        <BackLink fallback="/admin" />
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>

      <nav aria-label={t("filtersLabel")}>
        <ul className="flex flex-wrap gap-2">
          {filters.map((key) => (
            <li key={key ?? "all"}>
              <Link
                href={{ pathname: "/admin/history", query: key ? { tipo: key } : {} }}
                aria-current={type === key ? "page" : undefined}
                className="inline-flex h-10 items-center rounded-full bg-secondary px-4 text-sm font-medium aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
              >
                {t(`filters.${key ?? "all"}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {entries.length === 0 ? (
        <p className="rounded-2xl bg-card p-6 text-sm text-muted-foreground shadow-soft">{t("empty")}</p>
      ) : (
        <ol aria-label={t("listLabel")} className="flex flex-col gap-2">
          {entries.map((entry) => {
            const href = targetHref(entry);
            const key = actionKey(entry.action);
            const verb = key ? t(`actions.${key}`) : entry.action;
            return (
              <li key={entry.id} className="flex flex-col gap-1 rounded-2xl bg-card p-4 shadow-soft">
                <p>
                  {verb}
                  {entry.target_label && (
                    <>
                      {" "}
                      {href ? (
                        <Link href={href} className="font-medium underline decoration-1 underline-offset-4 hover:decoration-2">
                          {entry.target_label}
                        </Link>
                      ) : (
                        <span className={cn("font-medium", entry.action.endsWith(".deleted") && "text-muted-foreground")}>{entry.target_label}</span>
                      )}
                    </>
                  )}
                </p>
                <p className="text-sm text-muted-foreground">
                  {entry.actor_email ?? t("system")} ·{" "}
                  <time dateTime={entry.created_at}>{format.dateTime(new Date(entry.created_at), { dateStyle: "medium", timeStyle: "short" })}</time>
                </p>
              </li>
            );
          })}
        </ol>
      )}

      {entries.length === PAGE && (
        <Link
          href={{ pathname: "/admin/history", query: { ...(type ? { tipo: type } : {}), antes: String(entries[entries.length - 1].id) } }}
          className="self-center rounded-full bg-action px-5 py-2.5 text-sm font-medium text-action-foreground transition-colors hover:bg-action-hover"
        >
          {t("more")}
        </Link>
      )}
    </div>
  );
}
