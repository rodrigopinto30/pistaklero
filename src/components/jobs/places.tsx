import { Globe, MapPin } from "lucide-react";
import { Flag } from "@/components/flag";
import type { Place } from "@/lib/jobs/format";

/**
 * Un lugar con su bandera (una región o "Global" lleva un globo, porque no tiene bandera).
 * Si no entra, se corta con «…»; con `wrap`, el nombre baja de renglón (las etiquetas del detalle: que no quede ilegible).
 */
export function PlaceLabel({ place, wrap = false }: { place: Place; wrap?: boolean }) {
  return (
    <>
      {place.flag ? <Flag code={place.flag} /> : <Globe aria-hidden="true" className="size-4 shrink-0 text-meta-icon" />}
      <span className={wrap ? "min-w-0 break-words" : "min-w-0 truncate"}>{place.label}</span>
    </>
  );
}

/** Desde cuántos lugares (la ciudad cuenta) el detalle los muestra uno por uno, cada uno en su etiqueta (con menos, van juntos en una sola). */
const PLACE_CHIPS_FROM = 3;

export function showPlaceChips(places: Place[], city: string | null) {
  return places.length + (city ? 1 : 0) >= PLACE_CHIPS_FROM;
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

/** Muchos lugares (países): cada uno en su propia etiqueta, con su bandera, en un renglón aparte debajo de los datos de la oferta. */
export function PlaceChips({ places, city, label }: { places: Place[]; city: string | null; label: string }) {
  return (
    <div className="flex items-start gap-2">
      <MapPin aria-hidden="true" className="mt-1.5 size-4 shrink-0 text-meta-icon" />
      <ul aria-label={label} className="flex min-w-0 flex-wrap gap-2 text-sm">
        {city && <li className="max-w-full rounded-full bg-secondary px-3 py-1 break-words">{city}</li>}
        {places.map((place) => (
          <li key={place.key} className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full bg-secondary px-3 py-1">
            <PlaceLabel place={place} wrap />
          </li>
        ))}
      </ul>
    </div>
  );
}
