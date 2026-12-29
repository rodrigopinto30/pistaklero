import { z } from "zod";
import { MAX_FEEDBACK } from "@/lib/applications/feedback";
import { normalizeNewlines } from "@/lib/forms";

/*
 * Acciones masivas sobre postulantes: mover de etapa, descartar con la misma devolución y escribirles a varios a la vez.
 * Quién puede hacerlo y qué se saltea lo decide la base (`bulk_*`); acá viven los topes, las etapas que ofrece cada
 * pestaña, la forma de los datos y la traducción de los resultados y errores.
 */

/** Personas por tanda (igual que la marca de «Vista»). */
export const MAX_BULK = 50;
/** Largo del mensaje de la devolución al descartar y del mensaje directo (igual que de a una). */
export const MAX_REJECT_MESSAGE = 1000;
export const MAX_DIRECT_MESSAGE = 2000;

export type BulkTab = "received" | "viewed" | "shortlisted" | "interview" | "closed";
export type BulkStage = "shortlisted" | "interview";

const STAGES: Record<BulkTab, readonly BulkStage[]> = {
  received: ["shortlisted", "interview"],
  viewed: ["shortlisted", "interview"],
  shortlisted: ["interview"],
  interview: [],
  closed: [],
};

/** A qué etapas se puede mover en masa desde una pestaña («Contratada» no entra: no se deshace). */
export function bulkStagesFor(tab: BulkTab): readonly BulkStage[] {
  return STAGES[tab];
}

/** ¿Esta pestaña tiene acciones masivas? Cerradas no: ahí no hay nada que mover ni descartar. */
export function hasBulkActions(tab: BulkTab): boolean {
  return tab !== "closed";
}

/**
 * Las personas que quedan elegidas: solo las que se ven, sin pasarse del tope. Al filtrar o cambiar de pestaña, quien deja
 * de verse sale de la selección (así no se actúa sobre alguien que quedó oculto). Respeta el orden en que se ven.
 */
export function visibleSelection(selected: ReadonlySet<string>, visibleIds: readonly string[]): string[] {
  return visibleIds.filter((id) => selected.has(id)).slice(0, MAX_BULK);
}

/** «Elegir todas las que se ven»: hasta el tope (las primeras, en el orden en que se ven). */
export function selectAllVisible(visibleIds: readonly string[]): string[] {
  return visibleIds.slice(0, MAX_BULK);
}

// --- Datos que llegan al servidor ---------------------------------------------------------------------------------------

const uniqueIds = (ids: string[]) => new Set(ids).size === ids.length;
const applicationIds = z.array(z.uuid()).min(1).max(MAX_BULK).refine(uniqueIds);
/** La cuenta con la que se abrió la pestaña (el servidor comprueba que sea la de la sesión). */
const account = z.string().max(64).optional();

export const bulkMoveSchema = z.object({
  jobId: z.uuid(),
  applicationIds,
  to: z.enum(["shortlisted", "interview"]),
  account,
});

export const bulkRejectSchema = z.object({
  jobId: z.uuid(),
  applicationIds,
  skills: z.array(z.string().min(1).max(60)).max(MAX_FEEDBACK),
  criteria: z.array(z.string().min(1).max(40)).max(MAX_FEEDBACK),
  message: z
    .string()
    .max(MAX_REJECT_MESSAGE * 2)
    .transform((value) => normalizeNewlines(value).trim())
    .pipe(z.string().max(MAX_REJECT_MESSAGE)),
  account,
});

export const bulkMessageSchema = z.object({
  jobId: z.uuid(),
  applicationIds,
  body: z
    .string()
    .max(MAX_DIRECT_MESSAGE * 2)
    .transform((value) => normalizeNewlines(value).trim())
    .pipe(z.string().min(1).max(MAX_DIRECT_MESSAGE)),
  account,
});

// --- Errores de toda la tanda -------------------------------------------------------------------------------------------

export type BulkErrorCode =
  | "not_found"
  | "invalid_selection"
  | "invalid_transition"
  | "feedback_required"
  | "invalid_feedback"
  | "message_too_long"
  | "invalid_body"
  | "account_changed"
  | "unknown";

const ERROR_CODES: readonly BulkErrorCode[] = [
  "not_found",
  "invalid_selection",
  "invalid_transition",
  "feedback_required",
  "invalid_feedback",
  "message_too_long",
  "invalid_body",
];

/** Lo que la base contesta con `raise exception 'codigo'` para toda la tanda; cualquier otra cosa es «unknown». */
export function bulkErrorCode(error: { message?: string } | null | undefined): BulkErrorCode {
  return ERROR_CODES.find((code) => code === error?.message) ?? "unknown";
}

/** El código de la primera regla que no cumplió la entrada (por el campo, no por el texto del error). */
export function bulkSchemaErrorCode(error: z.ZodError): BulkErrorCode {
  const field = error.issues[0]?.path[0];
  if (field === "applicationIds" || field === "jobId" || field === "to") return "invalid_selection";
  if (field === "skills" || field === "criteria") return "invalid_feedback";
  if (field === "message") return "message_too_long";
  if (field === "body") {
    const issue = error.issues[0];
    return issue?.code === "too_big" ? "message_too_long" : "invalid_body";
  }
  return "unknown";
}

// --- Resultado por persona ------------------------------------------------------------------------------------------------

/** Qué pasó con cada postulación: `ok` o por qué se salteó (la base no revela más: nunca dice que alguien bloqueó). */
export const BULK_RESULTS = ["ok", "not_found", "invalid_transition", "closed", "unavailable", "rate_limited"] as const;
export type BulkResultCode = (typeof BULK_RESULTS)[number];
export type BulkFailureCode = Exclude<BulkResultCode, "ok">;

export const bulkRowsSchema = z.array(z.object({ application_id: z.uuid(), result: z.enum(BULK_RESULTS) }));

export type BulkSummary = {
  /** Las que se hicieron. */
  done: string[];
  /** Las que no, cada una con su motivo, en el mismo orden en que vinieron. */
  failed: { id: string; code: BulkFailureCode }[];
  /** Las que quedaron afuera por un límite: siguen elegidas para volver a intentar más tarde. */
  retry: string[];
};

export function summarizeBulk(rows: readonly { application_id: string; result: BulkResultCode }[]): BulkSummary {
  const summary: BulkSummary = { done: [], failed: [], retry: [] };
  for (const row of rows) {
    if (row.result === "ok") summary.done.push(row.application_id);
    else {
      summary.failed.push({ id: row.application_id, code: row.result });
      if (row.result === "rate_limited") summary.retry.push(row.application_id);
    }
  }
  return summary;
}

/** Lo que devuelven las acciones al navegador. */
export type BulkActionResult = { status: "done"; summary: BulkSummary } | { status: "error"; code: BulkErrorCode };

/**
 * Dónde se guarda el borrador del mensaje a varias personas: por oferta y por cuenta. Si en la misma pestaña sale una
 * persona del equipo y entra otra, la segunda no ve (ni manda con su nombre) lo que había escrito la primera.
 */
export function bulkDraftKey(jobId: string, account: string | null | undefined): string {
  return `pistaklero:draft:bulk-message:${account ?? "sin-cuenta"}:${jobId}`;
}
