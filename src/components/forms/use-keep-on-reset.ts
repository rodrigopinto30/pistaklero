"use client";

import { type RefObject, useEffect, useRef } from "react";

/**
 * React 19 reinicia el <form> después de cada acción (form.reset()). Los campos que se manejan con
 * estado (fecha, país, industria) volverían a quedar vacíos en pantalla aunque el estado conserve el valor: después
 * del reinicio, se vuelve a escribir lo que corresponde.
 */
export function useKeepOnReset(input: RefObject<HTMLInputElement | HTMLSelectElement | null>, value: string) {
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    // El evento "reset" llega antes de que se borren los campos: se corrige en la vuelta siguiente.
    const onReset = () =>
      setTimeout(() => {
        if (input.current) input.current.value = latest.current;
      });
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [input]);
}
