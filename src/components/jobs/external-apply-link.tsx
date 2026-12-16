"use client";

import { ExternalLink } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { useAccountId } from "@/components/account/account-context";
import { writePendingExternal } from "@/lib/applications/external";

/**
 * "Postularme" cuando la postulación es en otro sitio: abre ese sitio en una pestaña nueva (pasando
 * por nuestra ruta, que cuenta el clic) y deja anotado que, al volver, hay que preguntar
 * "¿Te postulaste?" (a candidatas y a quien no ingresó: `track`).
 */
export function ExternalApplyLink({
  jobId,
  title,
  company,
  track,
  className,
  ariaLabel,
  children,
}: {
  jobId: string;
  title: string;
  company: string;
  track: boolean;
  className?: string;
  ariaLabel?: string;
  children: ReactNode;
}) {
  const userId = useAccountId();
  const remember = () => {
    if (track) writePendingExternal({ jobId, title, company, at: Date.now(), userId });
  };
  return (
    <a
      href={`/api/jobs/${jobId}/apply`}
      target="_blank"
      rel="noopener noreferrer nofollow"
      aria-label={ariaLabel}
      className={className}
      onClick={remember}
      // El clic con la rueda (abrir en otra pestaña) no dispara "click".
      onAuxClick={(event: MouseEvent) => {
        if (event.button === 1) remember();
      }}
    >
      {children}
      <ExternalLink aria-hidden="true" className="size-4" />
    </a>
  );
}
