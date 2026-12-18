import { Globe } from "lucide-react";
import { Flag } from "@/components/flag";
import type { Place } from "@/lib/jobs/format";

/** Un lugar con su bandera (una región o "Global" lleva un globo, porque no tiene bandera). */
export function PlaceLabel({ place }: { place: Place }) {
  return (
    <>
      {place.flag ? <Flag code={place.flag} /> : <Globe aria-hidden="true" className="size-4 shrink-0 text-meta-icon" />}
      <span className="min-w-0 truncate">{place.label}</span>
    </>
  );
}

/** Todos los lugares de la oferta, con bandera y en varios renglones si hace falta (el detalle). */
export function PlaceList({ places, city, label }: { places: Place[]; city: string | null; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {city && <li>{places.length > 0 ? `${city},` : city}</li>}
      {places.map((place) => (
        <li key={place.key} className="inline-flex items-center gap-1.5">
          <PlaceLabel place={place} />
        </li>
      ))}
    </ul>
  );
}
