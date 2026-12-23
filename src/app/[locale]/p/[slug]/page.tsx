import { ExternalLink, Globe, MapPin } from "lucide-react";
import { GitHubIcon, LinkedInIcon } from "@/components/brand/social-icons";
import { linkHandle } from "@/lib/profile/links";
import { describeLanguages } from "@/lib/languages";
import { ExpandableImage } from "@/components/expandable-image";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { cache, type ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { PersonCover } from "@/components/talent/person-cover";
import { Masonry } from "@/components/masonry";
import { PostCard } from "@/components/posts/post-card";
import { requireProfilePage } from "@/lib/auth/guards";
import { getCurrentUser, isActiveAdmin } from "@/lib/auth/session";
import type { AppLocale } from "@/i18n/routing";
import { SaveCandidateButton } from "@/components/talent/save-candidate-button";
import { MessageButton } from "@/components/messages/message-button";
import { countryName, formatMonth } from "@/lib/geo";
import { projectPreviewUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { Markdown } from "@/components/markdown";
import { BackLink } from "@/components/back-link";
import { AccountModeration } from "@/components/admin/account-moderation";

/*
 * El perfil se ve solo con sesión (como el detalle de una oferta): quien no ingresó va al ingreso y vuelve acá, y ni se
 * registra una vista. Un reclutador primero registra la vista del día: la base limita a 200 perfiles "solo empresas" por día
 * (contra el robo masivo de perfiles). Después, RLS decide si puede verlo: si no, no hay fila y es un 404.
 * cache(): la metadata y la página comparten el mismo registro y la misma lectura.
 */
const loadCandidate = cache(async (slug: string) => {
  const supabase = await createClient();
  const { data: access } = await supabase.rpc("register_profile_view", { p_slug: slug });
  if (access === "limit") return { limited: true as const, candidate: null };
  // Primero el id (por el índice del slug y solo si se puede ver); después la fila por id, que usa su índice
  // aunque haya miles de candidatos (buscar por slug obligaba a revisar la visibilidad de todos).
  const { data: id } = await supabase.rpc("visible_candidate_id", { p_slug: slug });
  if (!id) return { limited: false as const, candidate: null };
  const { data } = await supabase.from("candidates").select("*, people(full_name, avatar_path)").eq("user_id", id).maybeSingle();
  return { limited: false as const, candidate: data };
});

export async function generateMetadata({ params }: PageProps<"/[locale]/p/[slug]">): Promise<Metadata> {
  // Solo con sesión: a un visitante no se le adelanta nada (ni el nombre) y no se registra la vista.
  if (!(await getCurrentUser())) return { robots: { index: false } };
  const { candidate } = await loadCandidate((await params).slug);
  if (!candidate) return {};
  return {
    title: candidate.people?.full_name,
    description: candidate.headline || undefined,
    // Ningún perfil se indexa: un buscador solo vería el ingreso.
    robots: { index: false },
  };
}

function Card({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  const id = `card-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id} className={`flex flex-col gap-3 rounded-2xl bg-card shadow-soft p-5 ${className ?? ""}`}>
      <h2 id={id} className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h2>
      {children}
    </section>
  );
}

function safeHost(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export default async function PublicProfilePage({ params }: PageProps<"/[locale]/p/[slug]">) {
  const { slug } = await params;
  // El perfil es solo con sesión: un visitante va a ingresar (o a crear la cuenta) y vuelve acá.
  const { user: viewer, profile: viewerProfile } = await requireProfilePage((await getLocale()) as AppLocale, { pathname: "/p/[slug]", params: { slug } }, "profile");
  const { limited, candidate } = await loadCandidate(slug);
  if (limited) {
    const tLimit = await getTranslations("PublicProfile.limit");
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 px-4 py-16">
        <BackLink fallback="/" />
        <h1 className="text-2xl font-semibold tracking-tight">{tLimit("title")}</h1>
        <p className="text-muted-foreground">{tLimit("body")}</p>
      </div>
    );
  }
  if (!candidate) notFound();

  const locale = await getLocale();
  const t = await getTranslations("PublicProfile");
  const tImages = await getTranslations("Images");
  const tp = await getTranslations("Profile");
  const supabase = await createClient();
  const id = candidate.user_id;

  const [skills, experiences, education, certifications, projects, posts, achievements] = await Promise.all([
    supabase.from("candidate_skills").select("level, skills(name_es, name_en)").eq("candidate_id", id),
    supabase.from("candidate_experiences").select("*").eq("candidate_id", id).order("start_date", { ascending: false }),
    supabase.from("candidate_education").select("*").eq("candidate_id", id).order("start_date", { ascending: false }),
    supabase.from("candidate_certifications").select("*").eq("candidate_id", id).order("issued_on", { ascending: false, nullsFirst: false }),
    supabase.from("candidate_projects").select("*").eq("candidate_id", id).order("created_at", { ascending: false }),
    supabase.rpc("post_cards", { p_author_id: id, p_limit: 12 }),
    supabase
      .from("candidate_achievements")
      .select("*")
      .eq("candidate_id", id)
      .order("achieved_on", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
  ]);
  // Las empresas pueden guardar el perfil (para todo su equipo).
  const viewerRole = viewerProfile.role;
  const viewerIsRecruiter = viewerRole === "recruiter";
  // El admin ve si la cuenta está suspendida (RLS le deja leer todos los perfiles).
  const moderated = viewerRole === "admin" && (await isActiveAdmin()) ? (await supabase.from("profiles").select("id, suspended_at").eq("id", id).maybeSingle()).data : null;
  const saved = viewerIsRecruiter ? Boolean((await supabase.rpc("is_candidate_saved", { p_candidate_id: id })).data) : false;
  // "Mensaje": si le puede escribir (y no es su propio perfil).
  const canMessage = viewer.id !== id && Boolean((await supabase.rpc("can_i_message", { p_recipient: id })).data);

  const period = (start: string, end: string | null) =>
    `${formatMonth(start, locale)} – ${end ? formatMonth(end, locale) : tp("entries.present")}`;
  const location = [candidate.city, countryName(candidate.country, locale)].filter(Boolean).join(", ");
  const tLevels = await getTranslations("Languages.levels");
  const languages = describeLanguages(candidate.languages, locale, (level) => tLevels(level));
  // Cada enlace con su logo y, debajo, el usuario o la dirección (más fácil de reconocer que "GitHub" a secas).
  type ProfileLink = { label: string; url: string; handle: string; icon: ReactNode; tone: string };
  const links = [
    candidate.linkedin_url && {
      label: "LinkedIn",
      url: candidate.linkedin_url,
      handle: linkHandle(candidate.linkedin_url, "linkedin"),
      icon: <LinkedInIcon />,
      tone: "bg-[#0a66c2]/10 text-[#0a66c2]",
    },
    candidate.github_url && {
      label: "GitHub",
      url: candidate.github_url,
      handle: linkHandle(candidate.github_url, "github"),
      icon: <GitHubIcon />,
      tone: "bg-foreground/5 text-foreground",
    },
    candidate.website_url && {
      label: t("website"),
      url: candidate.website_url,
      handle: linkHandle(candidate.website_url, "website"),
      icon: <Globe className="size-5" />,
      tone: "bg-violet/10 text-violet",
    },
  ].filter(Boolean) as ProfileLink[];

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-start gap-4 px-4 py-8 md:grid-cols-3">
      <BackLink fallback="/" className="md:col-span-3" />
      {moderated && <AccountModeration account={{ id, name: candidate.people?.full_name ?? "", suspended: Boolean(moderated.suspended_at) }} locale={locale} className="md:col-span-3" />}
      {/* Como en LinkedIn: la portada arriba y la foto montada sobre su borde. */}
      <section className="overflow-hidden rounded-2xl bg-card shadow-soft md:col-span-3">
        <PersonCover
          name={candidate.people?.full_name ?? ""}
          coverPath={candidate.cover_path}
          tooltip={tImages("coverOf", { name: candidate.people?.full_name ?? "" })}
          expandable
          className="aspect-[4/1] max-h-56 min-h-28 w-full"
        />
        <div className="flex flex-col gap-3 px-6 pb-6">
          {/* La foto se monta sobre el borde de la portada; los botones, a su derecha. */}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Avatar path={candidate.people?.avatar_path} name={candidate.people?.full_name ?? ""} size="xl" expandable className="-mt-12 ring-4 ring-card md:-mt-16 md:size-32" />
            {(viewerIsRecruiter || canMessage) && (
              <div className="flex flex-wrap gap-2 pt-3">
                {canMessage && <MessageButton userId={id} name={candidate.people?.full_name ?? ""} />}
                {viewerIsRecruiter && <SaveCandidateButton candidateId={id} name={candidate.people?.full_name ?? ""} saved={saved} variant="full" />}
              </div>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">{candidate.people?.full_name}</h1>
            {candidate.headline && <p className="text-lg text-muted-foreground">{candidate.headline}</p>}
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-full bg-primary px-3 py-1 font-medium text-primary-foreground">
                {t("availability", { value: tp(`preferences.availabilityOptions.${candidate.availability}`) })}
              </span>
              {location && (
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <MapPin aria-hidden="true" className="size-4 text-meta-icon" />
                  {location}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Dos columnas que crecen por separado: ninguna tarjeta se estira para igualar a la de al lado. */}
      <div className="flex flex-col gap-4 md:col-span-2">
        {candidate.bio && (
          <Card title={t("about")}>
            <Markdown>{candidate.bio}</Markdown>
          </Card>
        )}
        {(projects.data ?? []).length > 0 && (
          <Card title={t("projects")}>
            <ul className="grid gap-3 sm:grid-cols-2">
              {projects.data!.map((p) => (
                <li key={p.id} className="flex flex-col gap-2 overflow-hidden rounded-xl bg-muted/60 p-4">
                  {p.preview_path && (
                    // Decorativa: el título y el enlace dicen de qué se trata. WebP 1200×630 ya optimizado.
                    <ExpandableImage src={projectPreviewUrl(p.preview_path)!} label={tImages("previewOf", { title: p.title })} shape="wide" className="-mx-4 -mt-4 mb-1 flex w-[calc(100%+2rem)] max-w-none">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={projectPreviewUrl(p.preview_path)!} alt="" width={1200} height={630} loading="lazy" className="aspect-[1200/630] w-full object-cover" />
                    </ExpandableImage>
                  )}
                  <h3 className="font-medium">{p.title}</h3>
                  {p.description && <div className="text-sm text-muted-foreground"><Markdown>{p.description}</Markdown></div>}
                  <div className="mt-auto flex flex-wrap gap-3 text-sm">
                    {p.url && (
                      <a href={p.url} rel="noopener noreferrer nofollow ugc" target="_blank" className="text-violet underline-offset-4 hover:underline">
                        <span className="sr-only">{t("viewProject", { project: p.title })}: </span>
                        {safeHost(p.url)}
                      </a>
                    )}
                    {p.repo_url && (
                      <a href={p.repo_url} rel="noopener noreferrer nofollow ugc" target="_blank" className="text-violet underline-offset-4 hover:underline">
                        <span className="sr-only">{t("viewRepo", { project: p.title })}: </span>
                        {safeHost(p.repo_url)}
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {(achievements.data ?? []).length > 0 && (
          <Card title={t("achievements")}>
            <ul className="flex flex-col gap-4">
              {achievements.data!.map((a) => (
                <li key={a.id} className="flex flex-col gap-1">
                  <h3 className="font-medium">
                    {a.url ? (
                      <a href={a.url} rel="noopener noreferrer nofollow ugc" target="_blank" className="text-violet underline-offset-4 hover:underline">
                        {a.title}
                        <span className="sr-only"> {tp("newTab")}</span>
                      </a>
                    ) : (
                      a.title
                    )}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {[tp(`entries.achievement.contexts.${a.context}`), formatMonth(a.achieved_on, locale)].filter(Boolean).join(" · ")}
                  </p>
                  <div className="text-sm"><Markdown>{a.description}</Markdown></div>
                  {a.result && (
                    <p className="text-sm">
                      <span className="font-medium">{tp("entries.achievement.resultLabel")}:</span> {a.result}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
        {(experiences.data ?? []).length > 0 && (
          <Card title={t("experience")}>
            <ol className="flex flex-col gap-4">
              {experiences.data!.map((e) => (
                <li key={e.id} className="flex flex-col gap-1">
                  <h3 className="font-medium">
                    {e.title} · <span className="text-muted-foreground">{e.company_name}</span>
                  </h3>
                  <p className="text-sm text-muted-foreground">{period(e.start_date, e.end_date)}</p>
                  {e.description && <div className="text-sm"><Markdown>{e.description}</Markdown></div>}
                </li>
              ))}
            </ol>
          </Card>
        )}
      </div>
      <div className="flex flex-col gap-4">
        {(links.length > 0 || languages.length > 0) && (
          <Card title={t("links")}>
            {links.length > 0 && (
              <ul className="flex flex-col gap-1">
                {links.map((link) => (
                  <li key={link.url}>
                    <a
                      href={link.url}
                      rel="noopener noreferrer nofollow ugc"
                      target="_blank"
                      className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-muted"
                    >
                      <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-full ${link.tone}`}>
                        {link.icon}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-medium">{link.label}</span>
                        <span title={link.handle} className="truncate text-sm text-violet group-hover:underline underline-offset-4">{link.handle}</span>
                      </span>
                      <ExternalLink aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                      <span className="sr-only"> {tp("newTab")}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {languages.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {t("languages")}:{" "}
                {languages.map((l, i) => (
                  <span key={l.code}>
                    {i > 0 && " · "}
                    {l.text}
                  </span>
                ))}
              </p>
            )}
          </Card>
        )}
        {(skills.data ?? []).length > 0 && (
          <Card title={t("skills")}>
            <ul className="flex flex-wrap gap-2">
              {skills.data!.map((s, i) => (
                <li key={i} className="rounded-full bg-secondary px-3 py-1 text-sm">
                  {(locale === "en" ? s.skills?.name_en : s.skills?.name_es) ?? ""}{" "}
                  <span className="text-muted-foreground">· {tp(`skills.levelOptions.${s.level}`)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {(education.data ?? []).length > 0 && (
          <Card title={t("education")}>
            <ol className="flex flex-col gap-3">
              {education.data!.map((e) => (
                <li key={e.id}>
                  <h3 className="font-medium">{e.degree}</h3>
                  <p className="text-sm text-muted-foreground">
                    {e.institution} · {period(e.start_date, e.end_date)}
                  </p>
                </li>
              ))}
            </ol>
          </Card>
        )}
        {(certifications.data ?? []).length > 0 && (
          <Card title={t("certifications")}>
            <ul className="flex flex-col gap-3">
              {certifications.data!.map((c) => (
                <li key={c.id}>
                  <h3 className="font-medium">
                    {c.credential_url ? (
                      <a href={c.credential_url} rel="noopener noreferrer nofollow ugc" target="_blank" aria-label={t("viewCredential", { name: c.name })} className="text-violet underline-offset-4 hover:underline">
                        {c.name}
                      </a>
                    ) : (
                      c.name
                    )}
                  </h3>
                  <p className="text-sm text-muted-foreground">{[c.issuer, formatMonth(c.issued_on, locale)].filter(Boolean).join(" · ")}</p>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      {(posts.data ?? []).length > 0 && (
        <section aria-labelledby="profile-posts" className="flex flex-col gap-4 md:col-span-3">
          <h2 id="profile-posts" className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
            {t("posts")}
          </h2>
          <Masonry className="lg:columns-3 xl:columns-3">
            {posts.data!.map((post) => (
              <li key={post.id}>
                <PostCard post={post} locale={locale} signedIn />
              </li>
            ))}
          </Masonry>
        </section>
      )}
    </div>
  );
}
