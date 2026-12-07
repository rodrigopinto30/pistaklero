import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { requireRecruiterPage } from "@/lib/auth/guards";
import { daysUntil } from "@/lib/jobs/format";
import { createClient } from "@/lib/supabase/server";
import type { AppLocale } from "@/i18n/routing";
import { loadJobFormOptions } from "../../_components/form-data";
import { JobForm } from "../../_components/job-form";
import { StatusControls } from "../../_components/status-controls";
import { JobManageHeader } from "../../_components/job-manage-header";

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

  const [{ data: requirements }, { data: questions }, options] = await Promise.all([
    supabase.from("job_requirements").select("name, years").eq("job_id", id).order("position"),
    supabase.from("job_questions").select("*").eq("job_id", id).order("position"),
    loadJobFormOptions(locale),
  ]);
  const question = (n: 1 | 2) => questions?.find((q) => q.position === n);
  const days = daysUntil(job.valid_through);
  const validDays = ["15", "30", "60", "90"].find((d) => Number(d) >= days) ?? "90";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8">
      <JobManageHeader job={job} current="edit" />
      <StatusControls jobId={job.id} title={job.title} status={job.status} locale={locale} />
      <JobForm
        locale={locale}
        jobId={job.id}
        mode={job.status === "draft" ? "draft" : "live"}
        countries={options.countries}
        saved={{
          title: job.title,
          description: job.description,
          language: job.language,
          area: job.area ?? "",
          seniority: job.seniority,
          employmentType: job.employment_type,
          workMode: job.work_mode,
          countryScope: job.is_global ? "global" : job.countries.length > 0 ? "countries" : "unspecified",
          countries: job.countries.join(","),
          city: job.city ?? "",
          salaryMin: String(job.salary_min ?? ""),
          salaryMax: String(job.salary_max ?? ""),
          salaryCurrency: job.salary_currency ?? "USD",
          salaryPeriod: job.salary_period ?? "month",
          salaryBasis: job.salary_basis ?? "gross",
          salaryNegotiable: job.salary_negotiable ? "on" : "",
          validDays,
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
    </div>
  );
}
