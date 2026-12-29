"use client";

import { Copy, Eye, EyeOff, Flag, MoreVertical, Pencil, SquareArrowOutUpRight, Trash2, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { deleteJobFromCard, duplicateJob, endJobSearch, setJobVisibilityFromCard } from "@/app/[locale]/dashboard/jobs/actions";
import type { JobStatus } from "@/components/jobs/job-status-badge";
import { EndSearchReasons } from "./end-search-reasons";
import { buttonVariants } from "@/components/ui/button";
import { deleteJob, setJobHidden } from "@/lib/admin/actions";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

type Confirm = "hide" | "show" | "end" | "delete" | "moderationHide" | "moderationDelete";

/**
 * Menú ⋮ de una oferta propia (en las tarjetas de Empleos, de la página de la empresa y de Mis ofertas, y en
 * el encabezado de la oferta en el panel): Ver postulantes (en Mis ofertas), Editar, Pausar (o Volver a
 * publicar), Finalizar búsqueda, Duplicar (en el encabezado) y Eliminar.
 * Las tarjetas no muestran botones sueltos: todas las acciones van acá (más prolijo). Todo lo que no es editar pide
 * confirmación; finalizar pide además cómo terminó, y cierra las postulaciones abiertas con aviso.
 * - Patrón "menu button" de WAI-ARIA: flechas para moverse, Esc para cerrar, el foco vuelve al botón.
 * - Va por encima del enlace que cubre la tarjeta (z-10): abrir el menú no abre la oferta.
 * - El admin, en "Mis ofertas": las que importó tienen las acciones de moderación (Ver oferta, Ocultar o
 *   Volver a publicar, Borrar) y pueden editarse (las demás acciones de una oferta propia no van), y puede volver a publicar una propia que ocultó.
 */
export function JobOwnerMenu({
  jobId,
  title,
  status,
  applicants = false,
  edit = true,
  duplicate = false,
  leaveOnDelete = false,
  admin,
  focusFallback,
  className,
}: {
  jobId: string;
  title: string;
  /** Suma "Ver postulantes" (no en las ofertas que se postulan en el sitio de la empresa). */
  applicants?: boolean;
  /** Publicada se puede ocultar; cerrada, volver a mostrar. Un borrador, una búsqueda finalizada (o lo que ocultó la moderación) no ofrece ninguna de las dos. */
  status: JobStatus;
  /** "Editar" (en el encabezado de la oferta no: ya es una pestaña). */
  edit?: boolean;
  /** Suma "Duplicar" (deja una copia como borrador). */
  duplicate?: boolean;
  /** Después de eliminar, a Mis ofertas (desde la página de la oferta, que deja de existir). */
  leaveOnDelete?: boolean;
  /** Quien mira es admin. `imported`: la oferta es de otra empresa (la cargó a mano), no se gestiona como propia. */
  admin?: { imported: boolean; slug: string };
  /** En un listado: adónde va el foco si esta tarjeta sale de la lista (borrada, o ya no coincide con el filtro). */
  focusFallback?: string;
  className?: string;
}) {
  const hidden = status === "closed";
  const t = useTranslations("Jobs.ownerMenu");
  const tConfirm = useTranslations("Confirm");
  const tEnd = useTranslations("Jobs.endSearch");
  const tModeration = useTranslations("Moderation");
  const locale = useLocale();
  const draft = status === "draft";
  const imported = admin?.imported ?? false;
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const wrapper = useRef<HTMLDivElement>(null);

  // Al desmontarse (antes de sacarlo del DOM) todavía se sabe si tenía el foco.
  useLayoutEffect(() => {
    const node = wrapper.current;
    return () => {
      if (focusFallback && node?.contains(document.activeElement)) document.getElementById(focusFallback)?.focus();
    };
  }, [focusFallback]);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const onPointer = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node) && !button.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  useEffect(() => {
    if (confirm) dialog.current?.showModal();
  }, [confirm]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  const onMenuKey = (event: React.KeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      items[event.key === "Home" ? 0 : items.length - 1]?.focus();
    } else if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      close();
    }
  };

  const confirmation = (kind: Confirm) => {
    if (kind === "moderationHide") return { heading: tModeration("hideJob.title", { title }), description: tModeration("hideJob.description"), label: tModeration("hideConfirm"), action: setJobHidden };
    if (kind === "moderationDelete") return { heading: tModeration("deleteJob.title", { title }), description: tModeration("deleteJob.description"), label: tModeration("deleteConfirm"), action: deleteJob };
    if (kind === "end") return { heading: tEnd("title", { title }), description: tEnd("description"), label: tEnd("confirm"), action: endJobSearch };
    return {
      heading: kind === "delete" && draft ? tConfirm("deleteDraft.title") : t(`${kind}.title`, { title }),
      description: kind === "delete" && draft ? tConfirm("noUndo") : t(`${kind}.description`),
      label: t(`${kind}.confirm`),
      action: kind === "delete" ? deleteJobFromCard : setJobVisibilityFromCard,
    };
  };
  const shown = confirm ? confirmation(confirm) : null;
  const removal = confirm === "delete" || confirm === "moderationDelete";

  const ask = (kind: Confirm) => {
    setOpen(false);
    setConfirm(kind);
  };

  // Foco con el contorno global (visible también en alto contraste), hacia adentro para que no se recorte.
  const item = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm outline-offset-[-2px] hover:bg-muted focus-visible:bg-muted";

  const editItem = (
    <Link role="menuitem" tabIndex={-1} href={{ pathname: "/dashboard/jobs/[id]/edit", params: { id: jobId } }} className={item}>
      <Pencil aria-hidden="true" className="size-4 text-muted-foreground" />
      {t("edit")}
    </Link>
  );

  return (
    <div ref={wrapper} className={cn("relative z-10", className)}>
      <button
        ref={button}
        type="button"
        aria-label={t("label", { title })}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        onClick={() => setOpen(!open)}
        className="-m-2 inline-flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <MoreVertical aria-hidden="true" className="size-5" />
      </button>
      {open && (
        <div
          ref={menu}
          id={`${id}-menu`}
          role="menu"
          aria-label={t("label", { title })}
          onKeyDown={onMenuKey}
          className="absolute top-full right-0 z-50 mt-1 w-56 origin-top-right rounded-xl border border-border bg-card p-1 text-foreground shadow-soft-lg transition-[opacity,scale] starting:scale-95 starting:opacity-0"
        >
          {imported && (
            <Link role="menuitem" tabIndex={-1} href={{ pathname: "/jobs/[slug]", params: { slug: admin!.slug } }} className={item}>
              <SquareArrowOutUpRight aria-hidden="true" className="size-4 text-muted-foreground" />
              {t("viewItem")}
            </Link>
          )}
          {imported && edit && editItem}
          {imported && (status === "published" || status === "closed") && (
            <button role="menuitem" tabIndex={-1} type="button" onClick={() => ask("moderationHide")} className={item}>
              <EyeOff aria-hidden="true" className="size-4 text-muted-foreground" />
              {tModeration("hide")}
            </button>
          )}
          {admin && status === "hidden" && (
            <form action={setJobHidden} onSubmit={close} className="contents">
              <input type="hidden" name="jobId" value={jobId} />
              <input type="hidden" name="hidden" value="false" />
              <button role="menuitem" tabIndex={-1} type="submit" className={item}>
                <Eye aria-hidden="true" className="size-4 text-muted-foreground" />
                {tModeration("restore")}
              </button>
            </form>
          )}
          {applicants && !imported && (
            <Link role="menuitem" tabIndex={-1} href={{ pathname: "/dashboard/jobs/[id]/applicants", params: { id: jobId } }} className={item}>
              <Users aria-hidden="true" className="size-4 text-muted-foreground" />
              {t("applicantsItem")}
            </Link>
          )}
          {edit && !imported && editItem}
          {!imported && (status === "published" || status === "closed") && (
            <button role="menuitem" tabIndex={-1} type="button" onClick={() => ask(hidden ? "show" : "hide")} className={item}>
              {hidden ? <Eye aria-hidden="true" className="size-4 text-muted-foreground" /> : <EyeOff aria-hidden="true" className="size-4 text-muted-foreground" />}
              {hidden ? t("showItem") : t("hideItem")}
            </button>
          )}
          {!imported && (status === "published" || status === "closed") && (
            <button role="menuitem" tabIndex={-1} type="button" onClick={() => ask("end")} className={item}>
              <Flag aria-hidden="true" className="size-4 text-muted-foreground" />
              {t("endItem")}
            </button>
          )}
          {duplicate && (
            <form action={duplicateJob} className="contents">
              <input type="hidden" name="jobId" value={jobId} />
              <input type="hidden" name="locale" value={locale} />
              <button role="menuitem" tabIndex={-1} type="submit" className={item}>
                <Copy aria-hidden="true" className="size-4 text-muted-foreground" />
                {t("duplicateItem")}
              </button>
            </form>
          )}
          <button role="menuitem" tabIndex={-1} type="button" onClick={() => ask(imported ? "moderationDelete" : "delete")} className={cn(item, "text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10")}>
            <Trash2 aria-hidden="true" className="size-4" />
            {imported ? tModeration("delete") : t("deleteItem")}
          </button>
        </div>
      )}

      {confirm && (
        <dialog
          ref={dialog}
          role="alertdialog"
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-description`}
          onClose={() => {
            setConfirm(null);
            button.current?.focus();
          }}
          className={cn(
            "m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-2xl bg-card p-6 text-foreground shadow-soft-lg backdrop:bg-black/50",
            confirm === "end" ? "w-[min(40rem,calc(100%-2rem))]" : "w-[min(28rem,calc(100%-2rem))]"
          )}
        >
          <form action={shown!.action} onSubmit={() => dialog.current?.close()}>
            <input type="hidden" name="jobId" value={jobId} />
            <input type="hidden" name="visibility" value={confirm === "show" ? "published" : "closed"} />
            {leaveOnDelete && <input type="hidden" name="leave" value={locale} />}
            {confirm === "moderationHide" && <input type="hidden" name="hidden" value="true" />}
            {/* Desde la lista se queda en la lista (desde la página de la oferta, al panel). */}
            {confirm === "moderationDelete" && <input type="hidden" name="stay" value="1" />}
            <h2 id={`${id}-title`} className="text-lg font-semibold">
              {shown!.heading}
            </h2>
            <p id={`${id}-description`} className="mt-2 text-sm text-muted-foreground">
              {shown!.description}
            </p>
            {confirm === "end" && <EndSearchReasons jobId={jobId} />}
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {/* El foco arranca en "Cancelar": un Enter apurado no oculta ni borra nada. */}
              <button type="button" autoFocus onClick={() => dialog.current?.close()} className={buttonVariants({ variant: "ghost" })}>
                {tConfirm("cancel")}
              </button>
              <button
                type="submit"
                className={cn(
                  buttonVariants({ variant: removal ? "destructive" : "default" }),
                  removal && "bg-destructive text-white hover:bg-destructive/90"
                )}
              >
                {shown!.label}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  );
}
