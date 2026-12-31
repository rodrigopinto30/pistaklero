"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, Fragment, startTransition, useActionState, useCallback, useState } from "react";
import { Avatar } from "@/components/avatar";
import { AvatarPreview } from "@/components/account/avatar-preview";
import { Emoji } from "@/components/emoji";
import { FailureAlert, isNoResponse } from "@/components/forms/failure-alert";
import { FormMessage, useFocusFirstError, valueOf } from "@/components/forms/field";
import { keepOnFailure } from "@/components/forms/keep-on-failure";
import { ImagePicker } from "@/components/forms/image-picker";
import { SkillChips } from "@/components/forms/skill-chips";
import { SectionCard } from "@/components/section-card";
import { Button } from "@/components/ui/button";
import { formValues, idleState } from "@/lib/forms";
import { languagesFromForm } from "@/lib/languages";
import { COVER_MAX_BYTES } from "@/lib/validation/company";
import { completeCandidateSetup } from "../actions";
import { type BasicsValues, BasicsFields } from "./basics-form";
import { EntryFields } from "./entries-section";
import { AVAILABILITY, RadioGroup } from "./preferences-form";
import { SalaryFields } from "./salary-form";
import { CvImport } from "./cv-import";
import type { CvPrefill } from "@/lib/cv-import/normalize";

type Option = { code: string; name: string };
const BLOCKS = ["experience", "education", "certification", "project", "achievement"] as const;
type Block = (typeof BLOCKS)[number];
const EMPTY_GROUPS: Record<Block, number[]> = { experience: [], education: [], certification: [], project: [], achievement: [] };

// Sin respuesta (red cortada, servidor caído) no sale la pantalla de error de Next ni se pierde nada de lo cargado (foto, CV
// leído, grupos de experiencia…). Los valores son los mismos que arma la acción para sus propios errores (los idiomas salen de
// varias filas). Si el servidor llegó a terminar el alta, reintentar lleva al perfil y lo avisa (y mantiene la privacidad que se
// pidió, sin ensanchar nunca una privacidad más cerrada). Límite conocido: si el reintento llega mientras el primer envío
// sigue corriendo en el servidor (la red del navegador se cortó pero el servidor no), o si el servidor se cae a mitad del
// alta, las experiencias se insertan otra vez; y el segundo envío puede quedar pisado por el primero en la visibilidad
// (ventana de un solo viaje a la base). Cerrarlo pide una función transaccional (migración). Por eso el aviso no afirma
// que no se guardó.
const completeKeepingValues = keepOnFailure(completeCandidateSetup, (formData) => ({
  ...formValues(formData),
  languages: JSON.stringify(languagesFromForm(formData)),
}), "unconfirmed_retry");

/** Los datos del CV como valores del formulario ("experience.3.title"…) y los grupos que hay que mostrar. */
function prefillToForm(cv: CvPrefill) {
  const values: Record<string, string> = { ...cv.basics, languages: JSON.stringify(cv.languages) };
  const groups: Record<Block, number[]> = { experience: [], education: [], certification: [], project: [], achievement: [] };
  let key = 0;
  for (const block of BLOCKS) {
    for (const item of cv[block]) {
      for (const [field, value] of Object.entries(item)) {
        values[`${block}.${key}.${field}`] = typeof value === "boolean" ? (value ? "on" : "") : value;
      }
      groups[block].push(key++);
    }
  }
  return { values, groups, next: key };
}

/**
 * Alta de la candidata: todo el perfil en un solo formulario, uno debajo del otro, y un único
 * "Finalizar registro". Los botones de guardar por sección aparecen recién después, para editar.
 * Se envía a mano (sin el reinicio automático de React): si algo falla, nada de lo escrito se pierde.
 */
export function CandidateSetupForm({
  locale,
  name,
  saved,
  countries,
  languages,
  skills,
  cvImport,
}: {
  locale: string;
  name: string;
  saved: BasicsValues;
  countries: Option[];
  languages: Option[];
  skills: { id: string; name: string }[];
  /** Si está disponible "Completar con mi CV" (hace falta la clave de la API de Claude). */
  cvImport: boolean;
}) {
  const t = useTranslations("Profile");
  const tSetup = useTranslations("Profile.setup");
  const tPerson = useTranslations("Person.avatar");
  const tPrefs = useTranslations("Profile.preferences");
  const tCv = useTranslations("CvImport");
  const [state, action, pending] = useActionState(completeKeepingValues, idleState);
  const formRef = useFocusFirstError(state);
  const errors = state.status === "error" ? state.fieldErrors : {};
  // Cada bloque arranca vacío; "Agregar" suma un grupo de campos (y "Quitar" lo saca).
  const [groups, setGroups] = useState<Record<Block, number[]>>(EMPTY_GROUPS);
  const [next, setNext] = useState(0);
  // Lo leído del CV: completa los campos (no guarda nada). Al cambiar, los campos se vuelven a armar.
  const [prefill, setPrefill] = useState<{ values: Record<string, string>; skills: CvPrefill["skills"]; version: number } | null>(null);
  const applyCv = useCallback((cv: CvPrefill) => {
    const form = prefillToForm(cv);
    setGroups(form.groups);
    setNext(form.next);
    setPrefill((current) => ({ values: form.values, skills: cv.skills, version: (current?.version ?? 0) + 1 }));
  }, []);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  };
  const add = (block: Block) => {
    setGroups((current) => ({ ...current, [block]: [...current[block], next] }));
    setNext((n) => n + 1);
  };
  const remove = (block: Block, key: number) =>
    setGroups((current) => ({ ...current, [block]: current[block].filter((k) => k !== key) }));
  const value = (field: string, fallback = "") => valueOf(state, field, prefill?.values[field] ?? fallback);

  return (
    <>
    {cvImport && (
      <SectionCard id="setup-cv" title={tCv("title")}>
        <CvImport mode="setup" locale={locale} onRead={applyCv} />
      </SectionCard>
    )}
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />

      <SectionCard id="setup-photo" title={tSetup("photo")} description={tSetup("photoHint")}>
        <ImagePicker
          name="avatar"
          label={tPerson("file")}
          hint={tPerson("hint")}
          shape="round"
          maxBytes={COVER_MAX_BYTES}
          placeholder={<Avatar path={null} name={name} size="xl" />}
          error={errors.avatar ? tSetup("imageError") : null}
          contextPreview={(url) => <AvatarPreview url={url} name={name} />}
        />
      </SectionCard>

      {/* Con un CV nuevo, los campos se vuelven a armar con lo leído (la foto queda como estaba). */}
      <Fragment key={prefill?.version ?? 0}>
      <SectionCard id="setup-basics" title={t("basics.title")}>
        <div className="flex flex-col gap-4">
          <BasicsFields
            idPrefix="setup"
            countries={countries}
            languages={languages}
            errors={errors}
            value={(field) => value(field, (saved[field] as string) ?? "")}
          />
        </div>
      </SectionCard>

      <SectionCard id="setup-skills" title={t("skills.title")} description={tSetup("skillsHint")}>
        <SkillChips name="skillIds" label={t("skills.skill")} catalog={skills} initial={prefill?.skills ?? []} />
      </SectionCard>

      {BLOCKS.map((block) => (
        <SectionCard key={block} id={`setup-${block}`} title={t(`entries.${block}.title`)} description={tSetup(`${block}Hint`)}>
          <div className="flex flex-col gap-4">
            {groups[block].map((key, index) => (
              <div key={key} role="group" aria-label={tSetup("itemN", { n: index + 1 })} className="group/entry flex flex-col gap-4 rounded-xl bg-muted/50 p-4">
                <EntryFields
                  block={block}
                  idPrefix={`setup-${block}-${key}`}
                  namePrefix={`${block}.${key}.`}
                  errors={errors}
                  value={(field) => value(`${block}.${key}.${field}`)}
                  current={value(`${block}.${key}.current`) === "on"}
                />
                <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => remove(block, key)}>
                  <X aria-hidden="true" />
                  {tSetup("removeItem")}
                </Button>
              </div>
            ))}
            <Button type="button" variant="secondary" className="self-start" onClick={() => add(block)}>
              <Plus aria-hidden="true" />
              {t(`entries.${block}.add`)}
            </Button>
          </div>
        </SectionCard>
      ))}

      </Fragment>

      <SectionCard id="setup-preferences" title={tPrefs("title")}>
        <div className="flex flex-col gap-4">
          <RadioGroup name="availability" legend={tPrefs("availability")} options={AVAILABILITY} labels={(o) => tPrefs(`availabilityOptions.${o}`)} saved="immediate" />
          {/* El perfil nace público; esta casilla lo deja solo para las empresas registradas (después se cambia desde el perfil).
              Va en su propio grupo, con su título, para que no se lea como una opción más de la disponibilidad. */}
          {/* La señal le dice a la acción que la casilla se mostró: sin ella, el perfil queda privado. */}
          <input type="hidden" name="visibilityChoice" value="1" />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">{tPrefs("visibility")}</legend>
            <label className="flex min-h-10 cursor-pointer items-start gap-3 rounded-lg bg-secondary px-3 py-2 text-sm has-checked:bg-primary/10">
              <input type="checkbox" name="privateProfile" defaultChecked={value("privateProfile") === "on"} aria-describedby="setup-private-hint" className="mt-0.5 size-4 shrink-0 accent-primary" />
              <span className="flex flex-col gap-0.5">
                <span className="font-medium">{tPrefs("privateProfile")}</span>
                <span id="setup-private-hint" className="text-muted-foreground">
                  {tPrefs("privateProfileHint")}
                </span>
              </span>
            </label>
          </fieldset>
        </div>
      </SectionCard>

      <SectionCard id="setup-salary" title={tSetup("salary")} description={t("salary.hint")}>
        <div className="flex flex-col gap-4">
          <SalaryFields idPrefix="setup-salary" errors={errors} value={(field, fallback) => value(field, fallback)} optional />
        </div>
      </SectionCard>

      <FailureAlert state={state} />
      <FormMessage state={isNoResponse(state) ? idleState : state} />
      <Button type="submit" size="lg" disabled={pending} className="self-stretch sm:self-start">
        {pending ? tSetup("submitting") : tSetup("submit")}
        {!pending && <Emoji symbol="🎉" />}
      </Button>
    </form>
    </>
  );
}
