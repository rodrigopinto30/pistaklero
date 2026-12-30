import { SlidersHorizontal } from "lucide-react";
import type { Metadata } from "next";
import { CountryPicker } from "@/components/forms/country-picker";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { Emoji } from "@/components/emoji";
import { GuestPreviewNote, GuestPreviewZone, GuestResultsStatus } from "@/components/guest-preview";
import { LoadMore } from "@/components/load-more";
import { MasonryBatches } from "@/components/masonry";
import { TalentCard } from "@/components/talent/talent-card";
import { buttonVariants } from "@/components/ui/button";
import { filtersButtonClass } from "@/components/ui/filters-button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { getCurrentProfile, getCurrentUser } from "@/lib/auth/session";
import { countryName, countryOptions } from "@/lib/geo";
import { GUEST_LIMIT, guestPreview, previewItemClass } from "@/lib/guest-preview";
import { createClient } from "@/lib/supabase/server";
import { getPathname, Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { FilterChips, queryWithout } from "@/components/filter-chips";

const PAGE_SIZE = 24;
const AVAILABILITY = ["immediate", "two_weeks", "freelance_only", "not_looking"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Talent");
  return { title: t("title"), robots: { index: false } };
}

/**
 * Talento: cualquiera explora perfiles. Las empresas ven los públicos y los «solo empresas» (nunca los ocultos ni los
 * de quien las bloqueó); el resto, solo los públicos; y quien no ingresó, una muestra difuminada sin el total (lo
 * recorta también la base). La tarjeta muestra lo justo; el perfil completo se abre aparte.
 */
export default async function TalentPage({ searchParams }: PageProps<"/[locale]/talent">) {
  await connection();
  const locale = (await getLocale()) as AppLocale;
  const profile = (await getCurrentUser()) ? await getCurrentProfile() : null;
  // Igual que la base: sin sesión, sin la bienvenida terminada o suspendida, es solo la muestra.
  const guest = !profile || Boolean(profile.suspended_at);
  // Guardar el perfil es cosa de las empresas (y escribirle desde la tarjeta también; desde su perfil público puede
  // escribirle cualquiera con sesión, como siempre).
  const isCompany = !guest && (profile.role === "recruiter" || profile.role === "admin");

  const t = await getTranslations("Talent");
  const tSearch = await getTranslations("Search");
  const tGuest = await getTranslations("Guest");
  const tAvailability = await getTranslations("Profile.preferences.availabilityOptions");
  const params = await searchParams;
  const text = (key: string) => (typeof params[key] === "string" ? (params[key] as string).trim().slice(0, 100) : "");
  const q = text("q");
  const skill = text("skill");
  const country = text("country");
  const availability = AVAILABILITY.find((a) => a === text("availability"));
  const page = guest ? 1 : Math.min(Math.max(Number(params.page) || 1, 1), 20);

  const supabase = await createClient();
  const [{ data }, { data: skills }] = await Promise.all([
    supabase.rpc("talent_cards", {
      p_query: q || undefined,
      p_skill: skill || undefined,
      p_country: country || undefined,
      p_availability: availability,
      p_limit: guest ? GUEST_LIMIT.masonry3 : PAGE_SIZE * page,
    }),
    supabase.from("skills").select("slug, name_es, name_en").order("slug"),
  ]);
  const people = data ?? [];
  const total = Number(people[0]?.total_count ?? 0);
  const preview = guest ? guestPreview("masonry3", people.length, total) : null;
  const skillName = (s: { name_es: string; name_en: string }) => (locale === "en" ? s.name_en : s.name_es);
  const filters = { ...(q ? { q } : {}), ...(skill ? { skill } : {}), ...(country ? { country } : {}), ...(availability ? { availability } : {}) };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">
          {t("title")} <Emoji symbol="🧑‍💻" />
        </h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>

      {/* Filtros: un formulario GET (funciona sin JavaScript y la URL se puede compartir). */}
      <form method="get" action={getPathname({ locale, href: "/talent" })} className="grid gap-3 rounded-2xl bg-card p-4 shadow-soft sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
        {q && <input type="hidden" name="q" value={q} />}
        <div className="flex flex-col gap-2">
          <Label htmlFor="talent-skill">{t("skill")}</Label>
          <NativeSelect id="talent-skill" name="skill" defaultValue={skill}>
            <option value="">{t("any")}</option>
            {(skills ?? []).map((s) => (
              <option key={s.slug} value={s.slug}>
                {skillName(s)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="talent-country">{t("country")}</Label>
          <CountryPicker id="talent-country" name="country" options={countryOptions(locale)} defaultValue={country ?? ""} emptyLabel={t("any")} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="talent-availability">{t("availability")}</Label>
          <NativeSelect id="talent-availability" name="availability" defaultValue={availability ?? ""}>
            <option value="">{t("any")}</option>
            {AVAILABILITY.map((a) => (
              <option key={a} value={a}>
                {tAvailability(a)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <button type="submit" className={filtersButtonClass({ active: Boolean(skill || country || availability) })}>
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          {t("apply")}
        </button>
      </form>

      <FilterChips
        chips={(
          [
            ["q", q ? tSearch("chips.query", { q }) : null],
            ["skill", skill ? skillName((skills ?? []).find((s) => s.slug === skill) ?? { name_es: skill, name_en: skill }) : null],
            ["country", country ? (countryName(country, locale) ?? country) : null],
            ["availability", availability ? tAvailability(availability) : null],
          ] as const
        )
          .filter((entry): entry is [typeof entry[0], string] => entry[1] !== null)
          .map(([key, label]) => ({ key, label, href: { pathname: "/talent" as const, query: queryWithout(filters, key) } }))}
        clearHref="/talent"
      />

      {preview ? (
        <>
          <GuestResultsStatus query={q || undefined} />
          {preview.visible && <GuestPreviewNote kind="talent" noteClass={preview.noteClass} />}
        </>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {q ? t("countFor", { count: total, query: q }) : t("count", { count: total })}
        </p>
      )}

      {people.length > 0 ? (
        <MasonryBatches label={t("title")} className="xl:columns-3" size={guest ? people.length : PAGE_SIZE}>
          {people.map((person, index) => (
            <li key={person.user_id} className={guest ? previewItemClass(index) : undefined}>
              <TalentCard person={person} locale={locale} saved={isCompany ? person.saved : undefined} />
            </li>
          ))}
        </MasonryBatches>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-2xl bg-card p-6 shadow-soft">
          {/* Sin filtros ni búsqueda, «vacío» no es culpa de lo que se pidió: todavía no hay perfiles públicos
              (los que ya existían quedaron «solo empresas»). Ahí no tiene sentido «Ver todos». */}
          <p>
            <Emoji symbol={q || skill || country || availability ? "🔍" : "🌱"} className="mr-1.5" />
            {q || skill || country || availability ? t("empty") : t("emptyAll")}
          </p>
          {q || skill || country || availability ? (
            <Link href="/talent" className={buttonVariants({ variant: "outline" })}>
              {t("clear")}
            </Link>
          ) : (
            guest && (
              <Link href="/sign-up" className={buttonVariants()}>
                {tGuest("signUp")}
              </Link>
            )
          )}
        </div>
      )}

      {preview?.visible && <GuestPreviewZone kind="talent" layout="masonry3" zoneClass={preview.zoneClass} returnTo="/talent" params={params} />}
      {!guest && (
        <LoadMore
          href={{ pathname: "/talent", query: { ...filters, page: String(page + 1) } }}
          hasMore={people.length < total && page < 20}
          className={buttonVariants({ variant: "outline", className: "self-center" })}
        >
          {t("more")}
        </LoadMore>
      )}
    </div>
  );
}
