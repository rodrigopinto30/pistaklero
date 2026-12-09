import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { type EntryBlock, entrySchemas } from "@/lib/validation/profile";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Guarda (crea o edita) una fila del bloque. Cada tabla tiene sus columnas. */
export async function writeEntry(supabase: Supabase, userId: string, block: EntryBlock, id: string | null, values: Record<string, string>) {
  switch (block) {
    case "experience": {
      const d = entrySchemas.experience.parse(values);
      const row = { company_name: d.companyName, title: d.title, start_date: d.startDate, end_date: d.endDate ?? null, description: d.description };
      return id
        ? supabase.from("candidate_experiences").update(row).eq("id", id)
        : supabase.from("candidate_experiences").insert({ ...row, candidate_id: userId });
    }
    case "education": {
      const d = entrySchemas.education.parse(values);
      const row = { institution: d.institution, degree: d.degree, start_date: d.startDate, end_date: d.endDate ?? null };
      return id
        ? supabase.from("candidate_education").update(row).eq("id", id)
        : supabase.from("candidate_education").insert({ ...row, candidate_id: userId });
    }
    case "certification": {
      const d = entrySchemas.certification.parse(values);
      const row = { name: d.name, issuer: d.issuer, issued_on: d.issuedOn ?? null, credential_url: d.credentialUrl ?? null };
      return id
        ? supabase.from("candidate_certifications").update(row).eq("id", id)
        : supabase.from("candidate_certifications").insert({ ...row, candidate_id: userId });
    }
    case "project": {
      const d = entrySchemas.project.parse(values);
      const row = { title: d.title, description: d.description, url: d.url ?? null, repo_url: d.repoUrl ?? null };
      return id
        ? supabase.from("candidate_projects").update(row).eq("id", id).select("id").single()
        : supabase.from("candidate_projects").insert({ ...row, candidate_id: userId }).select("id").single();
    }
    case "achievement": {
      const d = entrySchemas.achievement.parse(values);
      const row = { title: d.title, context: d.context, description: d.description, result: d.result, achieved_on: d.achievedOn ?? null, url: d.url ?? null };
      return id
        ? supabase.from("candidate_achievements").update(row).eq("id", id)
        : supabase.from("candidate_achievements").insert({ ...row, candidate_id: userId });
    }
  }
}
