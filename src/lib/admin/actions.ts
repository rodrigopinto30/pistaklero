"use server";

import { flash } from "@/lib/flash.server";
import { refresh } from "next/cache";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "@/i18n/navigation";
import { parseLocale } from "@/i18n/locale";

/** Todas las funciones del admin vuelven a verificar el rol en la base; esto evita el viaje si no lo es. */
async function requireAdmin() {
  const profile = await getCurrentProfile();
  return profile?.role === "admin" && !profile.suspended_at ? createClient() : null;
}

export async function reviewReport(formData: FormData) {
  const supabase = await requireAdmin();
  const reportId = z.uuid().safeParse(formData.get("reportId"));
  const action = z.enum(["dismiss", "hide_job"]).safeParse(formData.get("reviewAction"));
  if (!supabase || !reportId.success || !action.success) return;
  await supabase.rpc("admin_review_report", { p_report_id: reportId.data, p_action: action.data });
  await flash("done");
  refresh();
}

export type TransferState = { status: "idle" } | { status: "done" } | { status: "error"; code: string };

/** Entrega una empresa sin reclamar a una cuenta nueva con ese email. */
export async function transferCompany(_prev: TransferState, formData: FormData): Promise<TransferState> {
  const supabase = await requireAdmin();
  const companyId = z.uuid().safeParse(formData.get("companyId"));
  const email = z.email().safeParse(String(formData.get("email") ?? "").trim());
  if (!supabase || !companyId.success || !email.success) return { status: "error", code: "invalid" };
  const { error } = await supabase.rpc("admin_transfer_company", { p_company_id: companyId.data, p_email: email.data });
  if (error) {
    const code = ["user_not_found", "already_onboarded", "not_unclaimed"].includes(error.message) ? error.message : "unknown";
    return { status: "error", code };
  }
  refresh();
  return { status: "done" };
}

export async function setCompanyStatus(formData: FormData) {
  const supabase = await requireAdmin();
  const companyId = z.uuid().safeParse(formData.get("companyId"));
  const status = z.enum(["active", "suspended"]).safeParse(formData.get("status"));
  if (!supabase || !companyId.success || !status.success) return;
  const { error } = await supabase.rpc("admin_set_company_status", { p_company_id: companyId.data, p_status: status.data });
  if (error) return;
  await flash(status.data === "suspended" ? "companySuspended" : "companyRestored");
  refresh();
}

export async function setUserSuspended(formData: FormData) {
  const supabase = await requireAdmin();
  const userId = z.uuid().safeParse(formData.get("userId"));
  const suspended = formData.get("suspended") === "true";
  if (!supabase || !userId.success) return;
  const { error } = await supabase.rpc("admin_set_user_suspended", { p_user_id: userId.data, p_suspended: suspended });
  if (error) return;
  await flash(suspended ? "userSuspended" : "userRestored");
  refresh();
}

export async function resolveMessageReport(formData: FormData) {
  const supabase = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("reportId"));
  if (!supabase || !id.success) return;
  await supabase.rpc("admin_resolve_message_report", { p_report_id: id.data });
  await flash("done");
  refresh();
}

/** Ocultar (hidden=true) o volver a publicar cualquier oferta, desde su página o desde el panel. */
export async function setJobHidden(formData: FormData) {
  const supabase = await requireAdmin();
  const jobId = z.uuid().safeParse(formData.get("jobId"));
  const hidden = formData.get("hidden") === "true";
  if (!supabase || !jobId.success) return;
  const { error } = await supabase.rpc("admin_set_job_hidden", { p_job_id: jobId.data, p_hidden: hidden });
  if (error) return;
  await flash(hidden ? "jobHidden" : "jobRestored");
  refresh();
}

/** Borrar cualquier oferta. La página de la oferta deja de existir: vuelve al panel. */
export async function deleteJob(formData: FormData) {
  const supabase = await requireAdmin();
  const jobId = z.uuid().safeParse(formData.get("jobId"));
  const locale = parseLocale(formData.get("locale"));
  if (!supabase || !jobId.success) return;
  const { error } = await supabase.rpc("admin_delete_job", { p_job_id: jobId.data });
  if (error) return;
  await flash("removed");
  redirect({ href: "/admin", locale });
}

/** Ocultar cualquier publicación (se vuelve a publicar con restorePost). */
export async function hidePost(formData: FormData) {
  const supabase = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!supabase || !id.success) return;
  const { error } = await supabase.rpc("admin_hide_post", { p_post_id: id.data });
  if (error) return;
  await flash("postHidden");
  refresh();
}
