"use client";

import { ChevronDown } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Un <select> sin estado (con `defaultValue`) no se entera de que su valor por defecto cambió: React solo
 * marca la opción por defecto al montarlo. Como React 19 reinicia el formulario después de cada acción, al
 * guardar volvía a mostrarse la opción con la que se había cargado la página y no la recién guardada (se veía
 * el nivel anterior y el siguiente guardado, de otro dato, lo escribía de nuevo). Con los campos de texto no
 * pasa porque React sí actualiza su `defaultValue`. Acá se hace lo mismo con el select: cuando cambia el valor
 * por defecto, pasa a ser el de la opción que corresponde y, si la persona no lo había tocado (o el
 * formulario acaba de reiniciarse), también el que se ve.
 */
function useFollowDefault(wrapper: React.RefObject<HTMLDivElement | null>, defaultValue: React.ComponentProps<"select">["defaultValue"]) {
  const wanted = defaultValue === undefined || Array.isArray(defaultValue) ? null : String(defaultValue);
  React.useLayoutEffect(() => {
    const select = wrapper.current?.querySelector("select");
    if (!select || select.multiple || wanted === null) return;
    const options = [...select.options];
    const untouched = options.every((option) => option.selected === option.defaultSelected);
    for (const option of options) option.defaultSelected = option.value === wanted;
    if (untouched) for (const option of options) option.selected = option.value === wanted;
  }, [wrapper, wanted]);
}

/*
 * <select> nativo con el estilo del sitio. Es el control más accesible y funciona sin JavaScript,
 * con teclado y con lectores de pantalla en todos los navegadores.
 */
function NativeSelect({ className, children, defaultValue, ...props }: React.ComponentProps<"select">) {
  const wrapper = React.useRef<HTMLDivElement>(null);
  useFollowDefault(wrapper, defaultValue);
  return (
    <div ref={wrapper} className="relative">
      <select
        data-slot="native-select"
        className={cn(
          "h-10 w-full appearance-none rounded-lg border border-input bg-field py-2 pr-9 pl-3 text-base aria-invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          className
        )}
        defaultValue={defaultValue}
        {...props}
      >
        {children}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}

export { NativeSelect };
