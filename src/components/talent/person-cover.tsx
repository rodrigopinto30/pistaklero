import { ExpandableImage } from "@/components/expandable-image";
import { ImageTooltip } from "@/components/image-tooltip";
import { personGradient } from "@/lib/people/cover";
import { candidateCoverUrl } from "@/lib/storage";
import { cn } from "@/lib/utils";

/**
 * Portada de una persona (perfil público y tarjeta de Talento): su imagen o, si no tiene, un degradé
 * claro con su tono. Es decorativa (el nombre siempre está escrito): alt vacío.
 */
export function PersonCover({
  name,
  coverPath,
  className,
  tooltip,
  inCard = false,
  expandable = false,
}: {
  name: string;
  coverPath: string | null | undefined;
  className?: string;
  /** "Portada de …" al pasar el mouse. */
  tooltip?: string;
  inCard?: boolean;
  /** Se amplía al hacer clic (en el perfil; no en las tarjetas, que se abren enteras). Usa el texto de `tooltip`. */
  expandable?: boolean;
}) {
  const cover = candidateCoverUrl(coverPath);
  if (!cover) return <div aria-hidden="true" style={{ backgroundImage: personGradient(name) }} className={className} />;
  // eslint-disable-next-line @next/next/no-img-element -- WebP de 1200×800 ya optimizado, desde nuestro Storage.
  const image = <img src={cover} alt="" width={1200} height={800} className="size-full object-cover" />;
  if (expandable && tooltip) {
    return (
      <ExpandableImage src={cover} label={tooltip} shape="wide" className={cn("flex", className)}>
        {image}
      </ExpandableImage>
    );
  }
  return tooltip ? (
    <ImageTooltip label={tooltip} inCard={inCard} className={cn("flex", className)}>
      {image}
    </ImageTooltip>
  ) : (
    <div className={cn("flex", className)}>{image}</div>
  );
}
