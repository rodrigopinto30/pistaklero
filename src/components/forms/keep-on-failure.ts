import { unstable_rethrow } from "next/navigation";
import { errorState, type FormState, formValues } from "@/lib/forms";

/**
 * Envuelve una Server Action de formulario para que, si el pedido ni llega (sin red, corte, error del servidor),
 * no suba la excepción: Next mostraría su pantalla de error y se perdería lo escrito. Se devuelve como un error
 * común («No pudimos guardar») con los campos como estaban, y el botón sigue activo para reintentar.
 *
 * Las redirecciones y los «no encontrado» de la acción también llegan acá como excepción (así se las avisa Next al
 * navegador): se vuelven a lanzar para que las maneje Next, no son un error de guardado (lo cubre el test unitario).
 */
export function keepOnFailure(action: (previous: FormState, formData: FormData) => Promise<FormState>) {
  return async function save(previous: FormState, formData: FormData): Promise<FormState> {
    try {
      return await action(previous, formData);
    } catch (error) {
      unstable_rethrow(error);
      return errorState(formValues(formData), {}, "unknown");
    }
  };
}
