import { cn } from "@/lib/utils";

/** Bandera como imagen (los emojis de bandera no se ven en Windows). Decorativa: el nombre va al lado. */
export function Flag({ code, className }: { code: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- SVG chico y estático, desde public/flags.
    <img
      src={`/flags/${code.toLowerCase()}.svg`}
      alt=""
      width={20}
      height={14}
      loading="lazy"
      className={cn("inline-block h-3.5 w-5 shrink-0 rounded-[3px] object-cover ring-1 ring-black/10", className)}
    />
  );
}
