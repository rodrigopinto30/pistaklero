import { BriefcaseBusiness, MapPin } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Avatar } from "@/components/avatar";
import { countryName } from "@/lib/geo";
import { cn } from "@/lib/utils";
import type { Database } from "@/lib/supabase/database.types";
import { Link } from "@/i18n/navigation";
import { PersonCover } from "./person-cover";
import { SaveCandidateButton } from "./save-candidate-button";
import { MessageButton } from "@/components/messages/message-button";

type Person = {
  user_id: string;
  slug: string;
  full_name: string;
  avatar_path: string | null;
  headline: string | null;
  city: string | null;
  country: string | null;
  availability: Database["public"]["Enums"]["availability"];
  skills: unknown;
  cover_path?: string | null;
  current_title?: string | null;
  current_company?: string | null;
};

// Alto de la portada: distinto para cada persona (siempre el mismo para la misma), así las tarjetas
// no miden todas igual y la grilla queda intercalada, como el resto del sitio.
const COVER_HEIGHTS = ["h-16", "h-20", "h-24", "h-28", "h-32"] as const;

function coverHeight(id: string) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return COVER_HEIGHTS[hash % COVER_HEIGHTS.length];
}

/**
 * Tarjeta de una persona (Talento y perfiles guardados), como en LinkedIn: su
 * portada arriba y la foto montada sobre el borde; nombre, titular, puesto actual, dónde está,
 * disponibilidad y sus habilidades principales. Toda la tarjeta abre el perfil; los botones (por
 * encima del enlace) le escriben o la guardan para el equipo; solo los ven las empresas.
 */
export async function TalentCard({ person, locale, saved, note, headingLevel = 2 }: { person: Person; locale: string; saved?: boolean; note?: string; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const t = await getTranslations("Talent");
  const tAvailability = await getTranslations("Profile.preferences.availabilityOptions");
  const location = [person.city, countryName(person.country, locale)].filter(Boolean).join(", ");
  const chips = (person.skills ?? []) as { slug: string; es: string; en: string }[];

  return (
    <article
      aria-labelledby={`talent-${person.user_id}`}
      className="relative flex flex-col overflow-hidden rounded-2xl bg-card shadow-soft transition-[box-shadow,translate] hover:-translate-y-0.5 hover:shadow-soft-lg"
    >
      {/* Decorativa: el nombre está escrito abajo. */}
      <PersonCover name={person.full_name} coverPath={person.cover_path} className={cn("w-full shrink-0", coverHeight(person.user_id))} />
      <div className="flex flex-col gap-3 px-5 pb-5">
        <div className="flex items-end justify-between gap-2">
          <Avatar path={person.avatar_path} name={person.full_name} size="lg" inCard className="-mt-8 ring-4 ring-card" />
          {saved !== undefined && (
            <div className="-mr-2 flex">
              <MessageButton userId={person.user_id} name={person.full_name} variant="icon" />
              <SaveCandidateButton candidateId={person.user_id} name={person.full_name} saved={saved} />
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <Heading id={`talent-${person.user_id}`} className="min-w-0 text-lg font-semibold">
            {/* El enlace cubre toda la tarjeta; su nombre accesible es el de la persona. */}
            {/* 24 px de alto: objetivo táctil mínimo aunque tenga los botones cerca (WCAG 2.5.8). */}
            <Link href={{ pathname: "/p/[slug]", params: { slug: person.slug } }} data-card-link className="block leading-7 after:absolute after:inset-0 after:rounded-2xl">
              {person.full_name}
            </Link>
          </Heading>
          {person.headline && <p className="line-clamp-2 text-sm text-muted-foreground">{person.headline}</p>}
        </div>
        {person.current_title && (
          <p className="flex items-start gap-1.5 text-sm">
            <BriefcaseBusiness aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>
              <span className="sr-only">{t("currentRoleLabel")}: </span>
              {person.current_company ? t("currentRole", { title: person.current_title, company: person.current_company }) : person.current_title}
            </span>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {location && (
            <span className="inline-flex items-center gap-1">
              <MapPin aria-hidden="true" className="size-4 text-meta-icon" />
              {location}
            </span>
          )}
          <span className={person.availability === "not_looking" ? "" : "font-medium text-verified"}>{tAvailability(person.availability)}</span>
        </div>
        {chips.length > 0 && (
          <ul aria-label={t("skills")} className="flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <li key={chip.slug} className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium">
                {locale === "en" ? chip.en : chip.es}
              </li>
            ))}
          </ul>
        )}
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
    </article>
  );
}
