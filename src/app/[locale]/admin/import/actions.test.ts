import { beforeEach, describe, expect, it, vi } from "vitest";

// Guardar una oferta importada es solo del admin: sin serlo no debe ni tocar la base (aunque la base, con su RLS, también lo
// impida). Se simula el perfil de quien llama y una base mínima que anota lo que se le escribe.
const state = vi.hoisted(() => ({
  profile: null as null | { role: string; suspended_at: string | null },
  clients: 0,
  job: null as null | { id: string; employer_website: string | null; valid_through: string },
  writes: [] as { table: string; kind: string; payload?: unknown }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("@/lib/flash.server", () => ({ flash: async () => {} }));
vi.mock("@/lib/auth/session", () => ({ getCurrentProfile: async () => state.profile }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    state.clients++;
    return {
      rpc: async () => ({ data: false, error: null }),
      from(table: string) {
        const make = (kind: string): Record<string, unknown> => {
          const builder: Record<string, unknown> = {
            select: () => builder,
            eq: () => builder,
            is: () => builder,
            maybeSingle: async () => ({ data: table === "jobs" ? state.job : null, error: null }),
            // Se puede esperar directo: lo que devuelve cada operación.
            then: (resolve: (value: unknown) => unknown) =>
              resolve({ data: kind === "update" ? [{ id: state.job?.id }] : [], error: null }),
          };
          return builder;
        };
        return {
          select: () => make("select"),
          update: (payload: unknown) => {
            state.writes.push({ table, kind: "update", payload });
            return make("update");
          },
          delete: () => {
            state.writes.push({ table, kind: "delete" });
            return make("delete");
          },
          insert: (payload: unknown) => {
            state.writes.push({ table, kind: "insert", payload });
            return make("insert");
          },
        };
      },
    };
  },
}));

const { saveImportedJob } = await import("./actions");

const JOB_ID = "6f1b1c0e-2b0e-4a43-9f43-4f0f6f5c1a11";
const valid = {
  jobId: JOB_ID,
  companyName: "Acme SA",
  externalUrl: "https://acme.example.com/empleos/1",
  title: "Analista de datos",
  summary: "Analizar datos de ventas y armar tableros para el equipo comercial.",
  language: "es",
  seniority: "junior",
  employmentType: "full_time",
  workMode: "remote",
  countryScope: "unspecified",
  city: "",
};

function formData(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
const save = (values: Record<string, string>) => saveImportedJob({ status: "idle" }, formData(values));
const FUTURE = new Date(Date.now() + 30 * 86_400_000).toISOString();

beforeEach(() => {
  state.profile = { role: "admin", suspended_at: null };
  state.clients = 0;
  state.job = { id: JOB_ID, employer_website: null, valid_through: FUTURE };
  state.writes = [];
});

describe("saveImportedJob: quién puede guardar", () => {
  it.each([
    ["sin sesión", null],
    ["una candidata", { role: "candidate", suspended_at: null }],
    ["una empresa", { role: "recruiter", suspended_at: null }],
    ["un admin suspendido", { role: "admin", suspended_at: "2026-12-01T00:00:00Z" }],
  ])("%s no guarda nada y ni toca la base", async (_name, profile) => {
    state.profile = profile;
    const result = await save(valid);
    expect(result.status).toBe("error");
    expect(state.clients).toBe(0);
    expect(state.writes).toEqual([]);
  });

  it("un id que no es un uuid no pasa", async () => {
    const result = await save({ ...valid, jobId: "no-es-un-uuid" });
    expect(result.status).toBe("error");
    expect(state.clients).toBe(0);
  });

  it("un admin guarda una oferta importada", async () => {
    const result = await save(valid);
    expect(result.status).toBe("success");
    expect(state.writes.find((w) => w.table === "jobs" && w.kind === "update")?.payload).toMatchObject({ title: "Analista de datos", employer_name: "Acme SA" });
  });

  it("si la oferta no es una importada a mano (no la encuentra), no escribe nada", async () => {
    state.job = null;
    const result = await save(valid);
    expect(result.status).toBe("error");
    expect(state.writes).toEqual([]);
  });
});

describe("saveImportedJob: datos y fecha de cierre", () => {
  it("con datos inválidos devuelve los errores y no escribe nada", async () => {
    const result = await save({ ...valid, title: "ab" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.fieldErrors.title).toBeDefined();
    expect(state.writes).toEqual([]);
  });

  it("una oferta vencida se corrige sin tocarle la fecha, y la conserva", async () => {
    state.job = { id: JOB_ID, employer_website: null, valid_through: "2020-01-15T23:59:59-03:00" };
    const result = await save({ ...valid, title: "Título corregido", validThrough: "2020-01-15" });
    expect(result.status).toBe("success");
    const update = state.writes.find((w) => w.table === "jobs" && w.kind === "update")?.payload as { title: string; valid_through: string };
    expect(update.title).toBe("Título corregido");
    expect(new Date(update.valid_through).getTime()).toBe(new Date("2020-01-15T23:59:59-03:00").getTime());
  });

  it("cambiarle la fecha por otra del pasado sigue sin valer", async () => {
    state.job = { id: JOB_ID, employer_website: null, valid_through: "2020-01-15T23:59:59-03:00" };
    const result = await save({ ...valid, validThrough: "2020-02-20" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.fieldErrors.validThrough?.code).toBe("past_date");
    expect(state.writes).toEqual([]);
  });

  it("una oferta con fecha futura no puede pasar a una fecha pasada", async () => {
    const result = await save({ ...valid, validThrough: "2020-02-20" });
    expect(result.status).toBe("error");
    expect(state.writes).toEqual([]);
  });
});
