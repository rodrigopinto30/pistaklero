"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef } from "react";
import { Field, useFocusFirstError, valueOf } from "@/components/forms/field";
import { FailureAlert, focusUnlessTyping } from "@/components/forms/failure-alert";
import { keepOnFailure } from "@/components/forms/keep-on-failure";
import { SubmitButton } from "@/components/forms/submit-button";
import { NativeSelect } from "@/components/ui/native-select";
import { Link } from "@/i18n/navigation";
import { createPost, type PostFormState, updatePost } from "@/lib/posts/actions";
import { TagInput } from "./tag-input";
import { type FormState, formValues } from "@/lib/forms";
import { RichTextarea } from "@/components/editor/rich-textarea";
import { RichTitleInput } from "@/components/editor/rich-title-input";

type Saved = { id?: string; title: string; body: string; language: string; tags?: string[] };

// Sin respuesta (red cortada, servidor caído) el texto escrito no se pierde ni sale la pantalla de error de Next. Al crear no se
// sabe si el servidor llegó a publicar (no hay clave que frene un duplicado): el aviso manda a mirar antes de reintentar.
// Al editar repetir es seguro.
const createKeepingText = keepOnFailure<PostFormState>(createPost, formValues, "unconfirmed");
const updateKeepingText = keepOnFailure<PostFormState>(updatePost);

/** Escribir o editar una publicación. El título y el texto tienen formato (editor visual). */
export function PostForm({ locale, saved }: { locale: string; saved?: Saved }) {
  const t = useTranslations("Posts.form");
  const tErrors = useTranslations("Posts.errors");
  const [state, action] = useActionState<PostFormState, FormData>(saved?.id ? updateKeepingText : createKeepingText, { status: "idle" });
  const banner = useRef<HTMLParagraphElement>(null);
  // El botón se deshabilita mientras envía y el foco se pierde: al fallar pasa al aviso (si la persona no está escribiendo).
  useEffect(() => {
    if (state.status === "post_error") focusUnlessTyping(banner.current);
  }, [state]);
  const formState: FormState = state.status === "post_error" ? { status: "error", fieldErrors: {}, values: state.values } : state;
  const formRef = useFocusFirstError(formState);
  const errors = formState.status === "error" ? formState.fieldErrors : {};
  const v = (name: Exclude<keyof Saved, "tags">, fallback = "") => valueOf(formState, name, saved?.[name] ?? fallback);

  return (
    <form ref={formRef} action={action} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      {saved?.id && <input type="hidden" name="id" value={saved.id} />}
      {state.status === "post_error" && (
        <p ref={banner} role="alert" tabIndex={-1} className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive focus:outline-none">
          {tErrors(state.code)}
        </p>
      )}
      <Field id="post-title" name="title" label={t("title")} required hint={t("titleHint")} error={errors.title}>
        {(p) => <RichTitleInput {...p} maxLength={120} defaultValue={v("title")} />}
      </Field>
      <Field id="post-language" name="language" label={t("language")} required error={errors.language} className="sm:max-w-xs">
        {(p) => (
          <NativeSelect {...p} defaultValue={v("language", locale)}>
            <option value="es" lang="es">
              Español
            </option>
            <option value="en" lang="en">
              English
            </option>
          </NativeSelect>
        )}
      </Field>
      <Field id="post-body" name="body" label={t("body")} required hint={t("bodyHint")} error={errors.body}>
        {(p) => <RichTextarea {...p} maxLength={5000} className="min-h-64" defaultValue={v("body")} />}
      </Field>
      <TagInput name="tags" initial={saved?.tags ?? []} />
      <p className="text-sm text-muted-foreground">{t("public")}</p>
      {/* El fallo sin respuesta se avisa junto al botón (el texto puede ser largo y el botón queda abajo). Al crear no se sabe si
          se publicó: el aviso manda a «Mis publicaciones» en otra pestaña, porque reintentar a ciegas la duplicaría. */}
      <FailureAlert
        state={formState}
        message={
          formState.status === "error" && formState.formError === "unconfirmed"
            ? tErrors.rich("unconfirmed", {
                link: (chunks) => (
                  <Link href="/my-posts" target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">
                    {chunks}
                  </Link>
                ),
              })
            : undefined
        }
      />
      {/* Tras un error lo escrito sigue sin guardar: el formulario se reinicia con esos valores y, sin esto, el botón los tomaría por «lo guardado» y quedaría en «sin cambios». */}
      <SubmitButton label={saved?.id ? t("save") : t("publish")} requireChanges={state.status === "idle" || state.status === "success"} />
    </form>
  );
}
