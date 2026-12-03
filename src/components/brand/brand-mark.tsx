import { cn } from "@/lib/utils";

/**
 * El ícono de Pistaklero (el mismo de src/app/icon.svg): una "P" con el punto lima de la pista.
 * Decorativo: va siempre junto al nombre, que es lo que leen los lectores de pantalla.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={cn("size-7 shrink-0", className)}>
      <rect width="64" height="64" rx="15" fill="#3d6b0a" />
      <path
        d="M22 50V15h11.5a11.5 11.5 0 0 1 0 23H22"
        fill="none"
        stroke="#fff"
        strokeWidth="8.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="45.5" cy="48.5" r="5.5" fill="#c6f26b" />
    </svg>
  );
}
