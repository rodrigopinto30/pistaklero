"use client";

import { useTranslations } from "next-intl";
import { type Ref, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { MAX_BULK } from "@/lib/applicants/bulk";
import { cn } from "@/lib/utils";

export type BulkKind = "move" | "reject" | "message";

/**
 * La barra de acciones sobre varias personas: «Elegir todas las que se ven», cuántas hay elegidas y Mover, Descartar y
 * Escribir. Está siempre en el mismo lugar, con los botones inactivos mientras no haya nadie elegido, así que elegir no
 * mueve nada; con alguien elegido queda pegada debajo del encabezado.
 */
export function BulkBar({
  count,
  visible,
  canMove,
  sticky,
  barRef,
  onToggleAll,
  onOpen,
}: {
  /** Las personas elegidas. */
  count: number;
  /** Las que se ven (con el filtro puesto). */
  visible: number;
  /** ¿Esta pestaña tiene a dónde mover? (Entrevista no.) */
  canMove: boolean;
  sticky: boolean;
  barRef: Ref<HTMLDivElement>;
  onToggleAll: (on: boolean) => void;
  onOpen: (kind: BulkKind) => void;
}) {
  const t = useTranslations("Applicants.bulk");
  const everyone = Math.min(visible, MAX_BULK);
  const checked = count > 0 && count === everyone;
  const checkbox = useRef<HTMLInputElement>(null);

  // «Algunas elegidas»: el estado intermedio solo existe como propiedad del elemento.
  useEffect(() => {
    if (checkbox.current) checkbox.current.indeterminate = count > 0 && !checked;
  }, [count, checked]);

  return (
    <div
      ref={barRef}
      role="group"
      aria-label={t("barLabel")}
      className={cn(
        "z-20 flex flex-col gap-2 rounded-2xl bg-card p-3 shadow-soft sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:px-4",
        sticky && "sticky top-[calc(var(--header-height,0px)+0.5rem)] shadow-soft-lg ring-1 ring-border"
      )}
    >
      <label className="inline-flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium">
        <input
          ref={checkbox}
          type="checkbox"
          checked={checked}
          onChange={(event) => onToggleAll(event.currentTarget.checked)}
          className="size-5 shrink-0 accent-primary"
        />
        {visible > MAX_BULK ? t("selectFirst", { max: MAX_BULK }) : t("selectAll")}
      </label>
      <p role="status" className="min-w-0 text-sm text-muted-foreground sm:flex-1">
        {count >= MAX_BULK ? t("countLimit", { max: MAX_BULK }) : t("count", { count })}
      </p>
      <div className="flex flex-wrap gap-2">
        {canMove && (
          <Button type="button" variant="secondary" disabled={count === 0} aria-haspopup="dialog" onClick={() => onOpen("move")}>
            {t("buttons.move")}
          </Button>
        )}
        <Button type="button" variant="destructive" disabled={count === 0} aria-haspopup="dialog" onClick={() => onOpen("reject")}>
          {t("buttons.reject")}
        </Button>
        <Button type="button" variant="outline" disabled={count === 0} aria-haspopup="dialog" onClick={() => onOpen("message")}>
          {t("buttons.message")}
        </Button>
      </div>
    </div>
  );
}
