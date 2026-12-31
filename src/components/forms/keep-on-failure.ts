import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { errorState, type FormErrorCode, type FormState, formValues } from "@/lib/forms";

/**
 * Una pestaña que quedó abierta de antes de una publicación nueva no reconoce la acción (Next lanza este error): reintentar
 * nunca va a funcionar, hay que recargar. El aviso lo dice en vez del «probá de nuevo» de siempre.
 */
const isOutdated = (error: unknown) => unstable_isUnrecognizedActionError(error);

/**
 * Envuelve una Server Action de formulario para que, si no hay respuesta (sin red, corte, error del servidor), no
 * suba la excepción: Next mostraría su pantalla de error y se perdería lo escrito. Se devuelve como un error
 * común («No pudimos guardar») con los campos como estaban, y el botón sigue activo para reintentar.
 *
 * Ojo: «sin respuesta» no es «no llegó». El servidor pudo hacer el trabajo y perderse solo la respuesta. Con una
 * acción que no se repite sin consecuencias (crear algo sin una clave única que frene el duplicado) el aviso no puede
 * decir «no se guardó»: tiene que mandar a mirar antes de reintentar (ver `recoverFromFailure`).
 *
 * `valuesOf` arma lo que se vuelve a mostrar: por defecto `formValues`, que se queda con un solo valor por nombre. Un
 * formulario con listas (requisitos, países, regiones) tiene que pasar el suyo (`jobFormValues`), igual al que usa
 * su acción para sus propios errores: si no, esas listas se vaciarían en pantalla y, al reintentar, se borrarían.
 *
 * `formError` es el aviso que se muestra: «unknown» («No pudimos guardar… probá de nuevo») sirve cuando repetir es
 * seguro (editar); al crear algo pasá «unconfirmed» (el aviso no afirma que no se guardó) para que mande a mirar antes de reintentar.
 *
 * Las redirecciones y los «no encontrado» de la acción también llegan acá como excepción (así se las avisa Next al
 * navegador): se vuelven a lanzar para que las maneje Next, no son un error de guardado (lo cubre el test unitario).
 */
export function keepOnFailure<State extends { status: string } = FormState>(
  // `NoInfer`: el tipo del estado sale del parámetro de la acción, no de lo que devuelve.
  action: (previous: State, formData: FormData) => Promise<NoInfer<State>>,
  valuesOf: (formData: FormData) => Record<string, string> = formValues,
  formError: FormErrorCode = "unknown",
) {
  // El estado de error común (`FormState`) tiene que ser parte de los estados del formulario.
  return async function save(previous: State, formData: FormData): Promise<State | FormState> {
    try {
      return await action(previous, formData);
    } catch (error) {
      unstable_rethrow(error);
      const state = errorState(valuesOf(formData), {}, isOutdated(error) ? "outdated" : formError);
      return state.status === "error" ? { ...state, at: Date.now() } : state;
    }
  };
}

/**
 * Lo mismo que `keepOnFailure` para un formulario cuyo contenido no vive en el formulario sino en el estado de React
 * (el último paso del asistente de posiciones: lo generado y corregido está en memoria y el formulario solo lleva
 * un campo oculto). No hay valores que devolver: el estado de error lo arma quien llama con `failure`, con la
 * forma que ese formulario ya sabe mostrar. Las redirecciones y los «no encontrado» siguen su camino.
 *
 * `failure` no sabe si el servidor llegó a hacer el trabajo: si crear dos veces es un problema, el estado que arme
 * tiene que decirlo (como `unconfirmed` en el asistente de posiciones) y no afirmar que no se creó nada.
 */
export function recoverFromFailure<State extends { status: string }>(
  action: (previous: State, formData: FormData) => Promise<NoInfer<State>>,
  failure: () => State,
) {
  return async function save(previous: State, formData: FormData): Promise<State> {
    try {
      return await action(previous, formData);
    } catch (error) {
      unstable_rethrow(error);
      return failure();
    }
  };
}
