import type { Metadata } from "next";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { CompanyCard } from "@/components/companies/company-card";
import { GuestPreviewNote, GuestPreviewZone, GuestResultsStatus } from "@/components/guest-preview";
import { LoadMore } from "@/components/load-more";
import { MasonryBatches } from "@/components/masonry";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/session";
import { GUEST_LIMIT, guestPreview, previewItemClass } from "@/lib/guest-preview";
import { createClient } from "@/lib/supabase/server";
import { Link } from "@/i18n/navigation";
import { Emoji } from "@/components/emoji";
import { FilterChips } from "@/components/filter-chips";

const PAGE_SIZE = 24;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Companies");
  return { title: t("metaTitle"), description: t("subtitle") };
}

export default async function CompaniesPage({ searchParams }: PageProps<"/[locale]/companies">) {
  await connection();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 200) : "";
  const page = Math.min(Math.max(Number(params.page) || 1, 1), 20);
  const locale = await getLocale();
  const t = await getTranslations("Companies");
  const tSearch = await getTranslations("Search");
  const signedIn = Boolean(await getCurrentUser());

  const supabase = await createClient();
  // Un visitante ve solo una muestra (unas 2 filas) y sin el total: el resto se le pide con la cuenta.
  const { data } = await supabase.rpc("company_cards", { p_query: q || undefined, p_limit: signedIn ? PAGE_SIZE * page : GUEST_LIMIT.masonry });
  const companies = data ?? [];
  const total = Number(companies[0]?.total_count ?? 0);
  const preview = signedIn ? null : guestPreview("masonry", companies.length, total);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")} <Emoji symbol="🏢" /></h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>
      <FilterChips chips={q ? [{ key: "q", label: tSearch("chips.query", { q }), href: "/companies" }] : []} clearHref="/companies" />
      {preview ? (
        <>
          <GuestResultsStatus query={q || undefined} />
          {preview.visible && <GuestPreviewNote kind="companies" noteClass={preview.noteClass} />}
        </>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {q ? t("countFor", { count: total, query: q }) : t("count", { count: total })}
        </p>
      )}
      {companies.length > 0 ? (
        <MasonryBatches label={t("title")} size={signedIn ? PAGE_SIZE : companies.length}>
          {companies.map((company, index) => (
            <li key={company.id} className={signedIn ? undefined : previewItemClass(index)}>
              <CompanyCard company={company} locale={locale} signedIn={signedIn} />
            </li>
          ))}
        </MasonryBatches>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-2xl bg-card p-6 shadow-soft">
          <p>{q ? t("emptySearch") : t("empty")}</p>
          {q && (
            <Link href="/companies" className={buttonVariants({ variant: "outline" })}>
              {t("seeAll")}
            </Link>
          )}
        </div>
      )}
      {preview?.visible && <GuestPreviewZone kind="companies" layout="masonry" zoneClass={preview.zoneClass} returnTo="/companies" params={params} />}
      {signedIn && (
        <LoadMore
          href={{ pathname: "/companies", query: { ...(q ? { q } : {}), page: String(page + 1) } }}
          hasMore={total > companies.length && page < 20}
          className={buttonVariants({ variant: "outline", className: "self-center rounded-full" })}
        >
          {t("loadMore")}
        </LoadMore>
      )}
    </div>
  );
}
