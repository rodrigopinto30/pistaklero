import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { ImportedJobForm } from "@/app/[locale]/admin/import/edit-form";
import { BackLink } from "@/components/back-link";
import { requireRecruiterPage } from "@/lib/auth/guards";
import { isActiveAdmin } from "@/lib/auth/session";
import { countryOptions } from "@/lib/geo";
import { importedFormValues } from "@/lib/jobs/imported";
import { Link } from "@/i18n/navigation";
import { closingDay } from "@/lib/jobs/closing-date";
import { toClock } from "@/lib/jobs/schedule";
import { canonicalTimeZone } from "@/lib/timezones";
import { createClient } from "@/lib/supabase/server";
import type { AppLocale } from "@/i18n/routing";
import { loadJobFormOptions } from "../../_components/form-data";
import { JobForm } from "../../_components/job-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Jobs");
  return { title: t("metaEdit"), robots: { index: false } };
}

export default async function EditJobPage({ params }: PageProps<"/[locale]/dashboard/jobs/[id]">) {
  const { id } = await params;
  const locale = (await getLocale()) as AppLocale;
  const { company } = await requireRecruiterPage(locale, { pathname: "/dashboard/jobs/[id]/edit", params: { id } });
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const { data: job } = await supabase.from("jobs").select("*").eq("id", id).eq("company_id", company.id).maybeSingle();
  if (!job) notFound();

  // Una importada a mano (de una empresa externa) la edita solo el admin, con el formulario con el que la importó.
  if (job.external_employer) {
    if (!(await isActiveAdmin()) || job.deleted_at) notFound();
    const { data: saved } = await supabase.from("job_requirements").select("name, years").eq("job_id", id).order("position");
    const t = await getTranslations("Import.edit");
    // Si está oculta, finalizada o vencida, no se ve en el sitio: la pantalla lo dice (igual se puede corregir).
    const visible = job.status === "published" && new Date(job.valid_through) > new Date();
    const stateOf = job.status === "hidden" ? "hidden" : job.status === "published" ? "expired" : "closed";
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8">
        <div className="flex flex-col gap-1">
          <BackLink fallback="/dashboard/jobs" />
          <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
          <p lang={job.language} className="text-lg font-medium break-words">
            {job.title}
          </p>
          <p className="text-muted-foreground">
            {visible ? t("subtitleVisible") : t("subtitleHidden", { state: stateOf })}{" "}
            <Link href={{ pathname: "/jobs/[slug]", params: { slug: job.slug } }} className="font-medium text-foreground underline underline-offset-4">
              {t("view")}
            </Link>
          </p>
        </div>
        <div className="rounded-2xl bg-card p-5 shadow-soft">
          <ImportedJobForm jobId={job.id} saved={importedFormValues(job, saved ?? [])} countries={countryOptions(locale)} />
        </div>
      </div>
    );
  }

  const [{ data: requirements }, { data: questions }, { count: applications }, options] = await Promise.all([
    supabase.from("job_requirements").select("name, years").eq("job_id", id).order("position"),
    supabase.from("job_questions").select("*").eq("job_id", id).order("position"),
    supabase.from("applications").select("id", { count: "exact", head: true }).eq("job_id", id),
    loadJobFormOptions(locale),
  ]);
  const question = (n: 1 | 2) => questions?.find((q) => q.position === n);

  return (
    <JobForm
      locale={locale}
      jobId={job.id}
      mode={job.status === "draft" ? "draft" : "live"}
      questionsLocked={(applications ?? 0) > 0}
      countries={options.countries}
      timezones={options.timezones}
      saved={{
        title: job.title,
        description: job.description,
        language: job.language,
        area: job.area ?? "",
        seniority: job.seniority,
        employmentType: job.employment_type,
        workMode: job.work_mode,
        countryScope: job.is_global ? "global" : job.countries.length > 0 || job.regions.length > 0 ? "countries" : "unspecified",
        countries: job.countries.join(","),
        regions: job.regions.join(","),
        city: job.city ?? "",
        salaryMin: String(job.salary_min ?? ""),
        salaryMax: String(job.salary_max ?? ""),
        salaryCurrency: job.salary_currency ?? "USD",
        salaryPeriod: job.salary_period ?? "month",
        salaryBasis: job.salary_basis ?? "gross",
        salaryNegotiable: job.salary_negotiable ? "on" : "",
        validThrough: closingDay(job.valid_through),
        workHoursStart: toClock(job.work_hours_start) ?? "",
        workHoursEnd: toClock(job.work_hours_end) ?? "",
        workTimezone: canonicalTimeZone(job.work_timezone) ?? "",
        flexibleHours: job.flexible_hours ? "on" : "",
        requirements: JSON.stringify((requirements ?? []).map((r) => ({ name: r.name, years: r.years ? String(r.years) : "" }))),
        question1Type: question(1)?.type ?? "none",
        question1Prompt: question(1)?.prompt ?? "",
        question1Options: (question(1)?.options ?? []).join("\n"),
        question2Type: question(2)?.type ?? "none",
        question2Prompt: question(2)?.prompt ?? "",
        question2Options: (question(2)?.options ?? []).join("\n"),
        applyMode: job.external_url ? "external" : "pistaklero",
        externalUrl: job.external_url ?? "",
      }}
    />
  );
}
