import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { BackLink } from "@/components/back-link";
import { LoadMore } from "@/components/load-more";
import { getCurrentUser, isActiveAdmin } from "@/lib/auth/session";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { getPathname, Link, redirect } from "@/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Admin.history");
  return { title: t("metaTitle"), robots: { index: false } };
}

const PAGE = 50;
/** «Ver más» suma 50 entradas por vez; con este tope de páginas juntas, sigue con una lista nueva desde donde quedó. */
const MAX_PAGES = 5;
const moreClass = "self-center rounded-full bg-action px-5 py-2.5 text-sm font-medium text-action-foreground transition-colors hover:bg-action-hover";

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
  const pages = typeof params.paginas === "string" && /^\d{1,2}$/.test(params.paginas) ? Math.min(Math.max(Number(params.paginas), 1), MAX_PAGES) : 1;
  // Desde dónde empieza esta lista: sin esto, desde lo más nuevo; con esto, las entradas anteriores a esa (id).
  const from = typeof params.antes === "string" && /^[1-9]\d{0,17}$/.test(params.antes) ? Number(params.antes) : undefined;

  const supabase = await createClient();
  // Cada pedido trae 50 (la función no da más de 100): para mostrar varias páginas juntas se encadenan por cursor,
  // así «Ver más» agrega al final de la lista y quien la lee no pierde el lugar.
  const entries: Database["public"]["Functions"]["admin_moderation_log"]["Returns"] = [];
  let cursor = from;
  for (let loaded = 0; loaded < pages; loaded++) {
    const { data } = await supabase.rpc("admin_moderation_log", { p_type: type ? TYPES[type] : undefined, p_before: cursor, p_limit: PAGE });
    const rows = data ?? [];
    entries.push(...rows);
    if (rows.length < PAGE) break;
    cursor = rows[rows.length - 1]!.id;
  }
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

      {from && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {t("olderNote")}
          <Link href={{ pathname: "/admin/history", query: type ? { tipo: type } : {} }} className="inline-flex h-10 items-center font-medium text-foreground underline underline-offset-4">
            {t("backToNewest")}
          </Link>
        </p>
      )}

      {entries.length === 0 ? (
        <p className="rounded-2xl bg-card p-6 text-sm text-muted-foreground shadow-soft">{from ? t("noMoreOlder") : t("empty")}</p>
      ) : (
        <ol aria-label={t("listLabel")} data-results className="flex flex-col gap-2">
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

      <LoadMore
        href={{ pathname: "/admin/history", query: { ...(type ? { tipo: type } : {}), ...(from ? { antes: String(from) } : {}), paginas: String(pages + 1) } }}
        hasMore={entries.length === PAGE * pages && pages < MAX_PAGES}
        className={moreClass}
      >
        {t("more")}
      </LoadMore>
      {/* Con el tope de páginas juntas, sigue con una lista nueva (arriba de todo) desde la última entrada vista. */}
      {entries.length === PAGE * pages && pages >= MAX_PAGES && (
        <Link href={{ pathname: "/admin/history", query: { ...(type ? { tipo: type } : {}), antes: String(entries[entries.length - 1]!.id) } }} className={moreClass}>
          {t("more")}
        </Link>
      )}
    </div>
  );
}
