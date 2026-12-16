import { Zap } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { ApplicationStatusBadge } from "@/components/applications/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentProfile, getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getPathname, Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { Emoji } from "@/components/emoji";
import { ApplyForm } from "./apply-form";

/** Lo que conviene completar para tener más chances, en orden de importancia (con su sección del perfil). */
const SUGGESTIONS = [
  { key: "headline", emoji: "✍️", hash: "basics-title" },
  { key: "experience", emoji: "💼", hash: "experience-title" },
  { key: "skills", emoji: "🛠️", hash: "skills-title" },
  { key: "photo", emoji: "📸", hash: "person-title" },
  { key: "bio", emoji: "🙋", hash: "basics-title" },
] as const;

/** Lo que ve cada persona en el lugar del botón "Postularme". */
export async function ApplyPanel({ jobId, slug, autoOpen = false }: { jobId: string; slug: string; autoOpen?: boolean }) {
  const locale = (await getLocale()) as AppLocale;
  const t = await getTranslations("Apply");

  if (!(await getCurrentUser())) {
    // Al volver, el formulario de postulación ya está abierto.
    const next = `${getPathname({ locale, href: { pathname: "/jobs/[slug]", params: { slug } } })}?postular=1`;
    return (
      <Link href={{ pathname: "/sign-in", query: { next } }} className={buttonVariants({ size: "lg", className: "w-full gap-2" })}>
        <Zap aria-hidden="true" className="size-4" />
        {t("apply")}
      </Link>
    );
  }

  const profile = await getCurrentProfile();
  if (profile?.role !== "candidate") return <p className="text-sm text-muted-foreground">{t("onlyCandidates")}</p>;

  const supabase = await createClient();
  const [{ data: existing }, { data: suggestions }, { data: questions }, { data: storedCv }] = await Promise.all([
    supabase.from("applications").select("status").eq("job_id", jobId).eq("candidate_id", profile.id).maybeSingle(),
    supabase.rpc("candidate_suggestions", { p_candidate_id: profile.id }),
    supabase.from("job_questions").select("id, type, prompt, options, required").eq("job_id", jobId).order("position"),
    supabase.from("candidate_cvs").select("file_name").eq("candidate_id", profile.id).maybeSingle(),
  ]);

  if (existing) {
    return (
      <div className="flex flex-col gap-2">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {t("alreadyApplied")} <ApplicationStatusBadge status={existing.status} />
        </p>
        <Link href="/my-applications" className={buttonVariants({ variant: "outline" })}>
          {t("viewApplications")}
        </Link>
      </div>
    );
  }

  const tips = SUGGESTIONS.filter((item) => suggestions?.includes(item.key));

  return (
    <div className="flex flex-col gap-3">
      <ApplyForm jobId={jobId} questions={questions ?? []} storedCv={storedCv ? { fileName: storedCv.file_name } : null} autoOpen={autoOpen} />
      {/* No hace falta para postularse, pero ayuda: con el perfil completo, las empresas responden más. */}
      {tips.length > 0 && (
        <section aria-labelledby="apply-tips" className="flex flex-col gap-2 rounded-xl bg-warn/10 p-4 text-sm">
          <h3 id="apply-tips" className="font-semibold">
            <Emoji symbol="💡" /> {t("tips.title")}
          </h3>
          <p className="text-muted-foreground">{t("tips.intro")}</p>
          <ul className="flex flex-col gap-1.5">
            {tips.map((tip) => (
              <li key={tip.key} className="flex gap-2">
                <Emoji symbol={tip.emoji} className="w-5 shrink-0 text-center" />
                <Link href={{ pathname: "/profile", hash: tip.hash }} className="underline-offset-4 hover:underline">
                  {t(`tips.${tip.key}`)}
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/profile" className={buttonVariants({ variant: "outline", size: "sm", className: "self-start" })}>
            {t("completeProfile")} <Emoji symbol="✨" />
          </Link>
        </section>
      )}
    </div>
  );
}
