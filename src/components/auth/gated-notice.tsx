import { getTranslations } from "next-intl/server";
import type { GatedKind } from "@/lib/auth/gated";

/** El aviso de por qué se pide ingresar (o crear la cuenta): empleos, empresas, publicaciones y perfiles se ven solo con sesión. */
export async function GatedNotice({ kind }: { kind: GatedKind }) {
  const t = await getTranslations("Auth.gated");
  return (
    <p role="status" className="rounded-xl bg-info/10 p-3 text-center text-sm text-info">
      {t(kind)}
    </p>
  );
}
