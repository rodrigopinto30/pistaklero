import { beforeEach, describe, expect, it, vi } from "vitest";

// La acción de guardar una oferta importada es solo del admin: sin serlo no debe ni tocar la base (aunque la base,
// con su RLS, también lo impida). Se simula el perfil de quien llama y se cuenta cuántas veces se pide el cliente.
const state = vi.hoisted(() => ({ profile: null as null | { role: string; suspended_at: string | null }, clients: 0 }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("@/lib/flash.server", () => ({ flash: async () => {} }));
vi.mock("@/lib/auth/session", () => ({ getCurrentProfile: async () => state.profile }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    state.clients++;
    throw new Error("no debería llegar a la base");
  },
}));

const { saveImportedJob } = await import("./actions");

const valid = {
  jobId: "6f1b1c0e-2b0e-4a43-9f43-4f0f6f5c1a11",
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

beforeEach(() => {
  state.profile = null;
  state.clients = 0;
});

describe("saveImportedJob: quién puede guardar", () => {
  it.each([
    ["sin sesión", null],
    ["una candidata", { role: "candidate", suspended_at: null }],
    ["una empresa", { role: "recruiter", suspended_at: null }],
    ["un admin suspendido", { role: "admin", suspended_at: "2026-12-01T00:00:00Z" }],
  ])("%s no guarda nada y ni toca la base", async (_name, profile) => {
    state.profile = profile;
    const result = await saveImportedJob({ status: "idle" }, formData(valid));
    expect(result.status).toBe("error");
    expect(state.clients).toBe(0);
  });

  it("un admin con datos inválidos recibe los errores sin tocar la base", async () => {
    state.profile = { role: "admin", suspended_at: null };
    const result = await saveImportedJob({ status: "idle" }, formData({ ...valid, title: "ab" }));
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.fieldErrors.title).toBeDefined();
    expect(state.clients).toBe(0);
  });

  it("un admin con un id que no es un uuid no pasa", async () => {
    state.profile = { role: "admin", suspended_at: null };
    const result = await saveImportedJob({ status: "idle" }, formData({ ...valid, jobId: "no-es-un-uuid" }));
    expect(result.status).toBe("error");
    expect(state.clients).toBe(0);
  });
});
