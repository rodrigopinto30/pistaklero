import { getLocale, getTranslations } from "next-intl/server";
import { Emoji } from "@/components/emoji";
import { Masonry } from "@/components/masonry";
import { buttonVariants } from "@/components/ui/button";
import { getPathname, Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { GUEST_LIMIT, guestReturnPath, type PreviewLayout, previewItemClass, type SearchParams } from "@/lib/guest-preview";
import { cn } from "@/lib/utils";

export type PreviewKind = "jobs" | "companies" | "posts" | "talent";

/** Cuántos renglones de texto tiene cada tarjeta de relleno: las listas intercaladas no miden todas lo mismo. */
const LINES = [3, 2, 4, 2, 3, 4, 2, 3];

/**
 * Una tarjeta de relleno: solo formas grises con la silueta de una tarjeta. No lleva ningún dato real, así que el
 * servidor no manda de más: lo que se ve borroso nunca existió en la página.
 */
function GhostCard({ lines }: { lines: number }) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-soft">
      <div className="flex items-center gap-3">
        <div className="size-10 shrink-0 rounded-xl bg-primary/25" />
        <div className="flex flex-1 flex-col gap-2">
          <div className="h-3.5 w-2/3 rounded-full bg-foreground/20" />
          <div className="h-3 w-1/3 rounded-full bg-foreground/10" />
        </div>
      </div>
      <div className="h-4 w-5/6 rounded-full bg-foreground/25" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: lines }, (_, i) => (
          <div key={i} className={cn("h-3 rounded-full bg-foreground/10", i === lines - 1 ? "w-1/2" : "w-full")} />
        ))}
      </div>
      <div className="flex gap-2">
        <div className="h-6 w-16 rounded-full bg-primary/20" />
        <div className="h-6 w-20 rounded-full bg-primary/20" />
        <div className="h-6 w-12 rounded-full bg-primary/20" />
      </div>
    </div>
  );
}

/** El aviso que reemplaza al total de la lista («22 empleos») para quien no ingresó. */
export async function GuestPreviewNote({ kind, noteClass, symbol }: { kind: PreviewKind; noteClass: string; symbol?: string }) {
  const t = await getTranslations("Guest");
  return (
    <p className={cn("items-start gap-1.5 text-sm text-muted-foreground", noteClass)}>
      {symbol && <Emoji symbol={symbol} />}
      <span>{t(`note.${kind}`)}</span>
    </p>
  );
}

/**
 * Lo que el total anunciaba a los lectores de pantalla en cada búsqueda (WCAG 4.1.3), sin el número: el visitante no lo
 * recibe. Siempre está en la página y su texto cambia con la búsqueda (`query`: lo que se buscó, si algo).
 */
export async function GuestResultsStatus({ query }: { query?: string }) {
  const t = await getTranslations("Guest");
  return (
    <p role="status" className="sr-only">
      {query ? t("status.forQuery", { query }) : t("status.updated")}
    </p>
  );
}

/**
 * Lo que sigue a las tarjetas nítidas para un visitante: tarjetas de relleno difuminadas que se desvanecen y, encima,
 * la invitación a ingresar (que acompaña al scroll). El relleno queda fuera del teclado y de los lectores de pantalla
 * (`aria-hidden` + `inert`): solo la invitación es contenido real.
 */
export async function GuestPreviewZone({
  kind,
  layout,
  zoneClass,
  returnTo,
  params,
}: {
  kind: PreviewKind;
  layout: PreviewLayout;
  zoneClass: string;
  /** La ruta de la lista a la que se vuelve después de ingresar (sin el idioma). */
  returnTo: "/" | "/companies" | "/posts" | "/talent";
  /** Lo que el visitante buscó o filtró: vuelve a eso, no a la lista pelada. */
  params: SearchParams;
}) {
  const t = await getTranslations("Guest");
  const locale = (await getLocale()) as AppLocale;
  const next = guestReturnPath(getPathname({ locale, href: returnTo }), params);
  const ghosts = Array.from({ length: GUEST_LIMIT[layout] }, (_, index) => (
    <li key={index} className={previewItemClass(index)}>
      <GhostCard lines={LINES[index % LINES.length]} />
    </li>
  ));
  return (
    <div className={cn("relative", zoneClass)}>
      <div
        aria-hidden="true"
        inert
        // Se muestra borroso desde el primer renglón y se desvanece hacia abajo: la lista «termina» sin un corte seco.
        className="pointer-events-none select-none blur-[7px] [mask-image:linear-gradient(to_bottom,transparent,black_14%,black_58%,transparent)]"
      >
        {layout === "grid" ? (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{ghosts}</ul>
        ) : (
          <Masonry className={layout === "masonry3" ? "xl:columns-3" : undefined}>{ghosts}</Masonry>
        )}
      </div>
      <div className="absolute inset-0 flex justify-center px-2">
        <section
          aria-labelledby={`guest-preview-${kind}`}
          className="sticky top-[calc(var(--header-height,4rem)+1.5rem)] mt-8 flex h-fit w-full max-w-md flex-col items-center gap-3 rounded-2xl bg-card p-6 text-center shadow-soft-lg ring-1 ring-border"
        >
          <h2 id={`guest-preview-${kind}`} className="text-balance text-lg font-semibold tracking-tight">
            {t(`title.${kind}`)}
          </h2>
          <p className="text-sm text-muted-foreground">{t("body")}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {/* Igual que el encabezado: «Crear cuenta» es la acción principal y «Ingresar» la secundaria. */}
            <Link href={{ pathname: "/sign-up", query: { next } }} className={buttonVariants({ className: "rounded-full" })}>
              {t("signUp")}
            </Link>
            <Link href={{ pathname: "/sign-in", query: { next } }} className={buttonVariants({ variant: "outline", className: "rounded-full" })}>
              {t("signIn")}
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
