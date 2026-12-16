import { z } from "zod";
import { getCurrentRecruiter } from "@/lib/auth/recruiter";
import { createClient } from "@/lib/supabase/server";
import { JobManageHeader } from "../_components/job-manage-header";
import { JobTabContent, JobTabLoading } from "../_components/job-tab-loading";

/**
 * Marco de las pestañas de una oferta (Resumen · Postulantes · Editar): el mismo ancho y el mismo
 * encabezado en las tres. Como el layout no se vuelve a dibujar al cambiar de pestaña, el título, el
 * estado, el menú y las pestañas quedan quietos; solo cambia lo de abajo (con un esqueleto si tarda).
 *
 * Sin sesión de empresa o si la oferta no es suya, deja pasar la página tal cual: es la página la que
 * manda al ingreso o muestra "no encontrado".
 */
export default async function JobLayout({ children, params }: LayoutProps<"/[locale]/dashboard/jobs/[id]">) {
  const { id } = await params;
  const recruiter = z.uuid().safeParse(id).success ? await getCurrentRecruiter() : null;
  if (!recruiter) return children;

  const supabase = await createClient();
  const { data: job } = await supabase.from("jobs").select("id, title, slug, status, source, valid_through, deleted_at").eq("id", id).eq("company_id", recruiter.company.id).eq("external_employer", false).maybeSingle();
  if (!job) return children;

  return (
    <JobTabLoading>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
        <JobManageHeader job={job} />
        <JobTabContent>{children}</JobTabContent>
      </div>
    </JobTabLoading>
  );
}
