"use client";

import { FileText, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ChangeEvent, useActionState, useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { keepOnFailure } from "@/components/forms/keep-on-failure";
import { notify } from "@/components/toaster";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { checkCvFile, type CvFileCheck } from "@/lib/cv-import/file";
import { cn } from "@/lib/utils";
import { type ApplyState, applyToJob } from "./apply-actions";

// Si el pedido ni llega (sin red), Next mostraría su pantalla de error y se perdería lo escrito: se vuelve un error común.
const applyKeepingInput = keepOnFailure(applyToJob);

type Question = { id: string; type: "short_text" | "single_choice"; prompt: string; options: string[] | null; required: boolean };

function Questions({ questions }: { questions: Question[] }) {
  const t = useTranslations("Apply");
  return (
    <>
      {questions.map((q) =>
        q.type === "short_text" ? (
          <div key={q.id} className="flex flex-col gap-2">
            <Label htmlFor={`answer-${q.id}`}>
              {q.prompt}
              {!q.required && <span className="font-normal text-muted-foreground"> {t("optional")}</span>}
            </Label>
            <Textarea
              id={`answer-${q.id}`}
              name={`answer_text_${q.id}`}
              maxLength={280}
              required={q.required}
              aria-describedby={`answer-${q.id}-hint`}
            />
            <p id={`answer-${q.id}-hint`} className="text-sm text-muted-foreground">
              {t("shortHint")}
            </p>
          </div>
        ) : (
          <fieldset key={q.id} className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">
              {q.prompt}
              {!q.required && <span className="font-normal text-muted-foreground"> {t("optional")}</span>}
            </legend>
            {(q.options ?? []).map((option, index) => (
              <label
                key={index}
                className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg bg-secondary px-3 py-2 text-sm has-checked:bg-primary/10 has-checked:text-primary"
              >
                <input type="radio" name={`answer_option_${q.id}`} value={index} required={q.required} className="size-4 shrink-0 accent-primary" />
                {option}
              </label>
            ))}
          </fieldset>
        )
      )}
    </>
  );
}

type CvChoice = "stored" | "upload" | "none";

/**
 * El CV que va con la postulación: el de "Mi CV", otro PDF solo para esta oferta, o ninguno. La empresa
 * descarga únicamente lo que se adjunta acá (nunca un CV armado con el perfil).
 */
function CvPicker({
  storedCv,
  choice,
  onChoice,
  file,
  onFile,
  serverProblem,
}: {
  storedCv: { fileName: string } | null;
  choice: CvChoice;
  onChoice: (choice: CvChoice) => void;
  file: "none" | "checking" | CvFileCheck;
  onFile: (file: "none" | "checking" | CvFileCheck) => void;
  serverProblem: string | null;
}) {
  const t = useTranslations("Apply.cv");
  const tCv = useTranslations("CvImport");
  const id = useId();
  const attempt = useRef(0);

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.currentTarget.files?.[0];
    const current = ++attempt.current;
    if (!chosen) return onFile("none");
    onFile("checking");
    const result = await checkCvFile(chosen);
    if (attempt.current === current) onFile(result);
  };
  const problem = choice === "upload" && (file === "not_pdf" || file === "too_large" || file === "too_many_pages") ? file : null;
  const options: { value: CvChoice; label: React.ReactNode }[] = [
    ...(storedCv
      ? [
          {
            value: "stored" as const,
            label: (
              <span className="flex min-w-0 items-center gap-2">
                <FileText aria-hidden="true" className="size-4 shrink-0" />
                <span className="truncate">{t("stored", { name: storedCv.fileName })}</span>
              </span>
            ),
          },
        ]
      : []),
    { value: "upload", label: t(storedCv ? "uploadOther" : "upload") },
    { value: "none", label: t("none") },
  ];

  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={`${id}-hint`}>
      <legend className="mb-2 text-sm font-medium">{t("legend")}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg bg-secondary px-3 py-2 text-sm has-checked:bg-primary/10 has-checked:text-primary"
        >
          <input
            type="radio"
            name="cv"
            value={option.value}
            defaultChecked={option.value === choice}
            onChange={() => {
              // Un PDF que todavía se está revisando no tiene que pisar el estado si la persona ya cambió de opción.
              attempt.current++;
              onChoice(option.value);
            }}
            className="size-4 shrink-0 accent-primary"
          />
          {option.label}
        </label>
      ))}
      {choice === "upload" && (
        <div className="flex flex-col gap-2 pt-1">
          <label htmlFor={`${id}-file`} className="text-sm font-medium">
            {t("file")}
          </label>
          <input
            id={`${id}-file`}
            name="cvFile"
            type="file"
            accept="application/pdf,.pdf"
            required
            onChange={choose}
            aria-invalid={problem || serverProblem ? true : undefined}
            aria-describedby={problem || serverProblem ? `${id}-problem` : undefined}
            className="text-sm file:mr-3 file:h-10 file:cursor-pointer file:rounded-full file:border-0 file:bg-action file:px-4 file:text-sm file:font-medium file:text-action-foreground hover:file:bg-action-hover"
          />
        </div>
      )}
      {(problem || serverProblem) && (
        <p id={`${id}-problem`} role="alert" className="text-sm text-destructive">
          {problem ? tCv(`errors.${problem}`) : t(serverProblem === "cv_no_file" ? "noFile" : serverProblem === "cv_failed" ? "failed" : "invalid")}
        </p>
      )}
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        {t(choice === "none" ? "noneHint" : "hint")}
      </p>
    </fieldset>
  );
}

/**
 * Botón "Postularme": abre un <dialog> nativo con el CV a adjuntar y las preguntas de la oferta. El
 * navegador maneja el foco, Esc y el fondo inerte (WCAG 2.1.2 y 2.4.3).
 */
export function ApplyForm({
  jobId,
  questions,
  storedCv,
  autoOpen = false,
}: {
  jobId: string;
  questions: Question[];
  storedCv: { fileName: string } | null;
  autoOpen?: boolean;
}) {
  const t = useTranslations("Apply");
  const tForm = useTranslations("Form");
  const [state, action, pending] = useActionState<ApplyState, FormData>(applyKeepingInput, { status: "idle" });
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const dialogId = useId();
  const initialChoice: CvChoice = storedCv ? "stored" : "none";
  const [choice, setChoice] = useState<CvChoice>(initialChoice);
  const [file, setFile] = useState<"none" | "checking" | CvFileCheck>("none");

  // «Ya te postulaste» no es un error de quien se postula: pasa cuando la respuesta de un envío anterior se perdió (o se
  // postuló desde otra pestaña). Se trata como lo que es, como hecho, igual que la tarjeta.
  const alreadyApplied = state.status === "apply_error" && state.code === "already_applied";
  const cvProblem = state.status === "apply_error" && state.code.startsWith("cv_") ? state.code : null;
  const errorText =
    state.status === "apply_error" && !cvProblem && !alreadyApplied
      ? t(`errors.${state.code as Exclude<typeof state.code, `cv_${string}`>}`)
      : state.status === "error"
        ? // Una pestaña que quedó abierta de antes de una publicación nueva: reintentar nunca va a funcionar, hay que recargar.
          state.formError === "outdated"
          ? tForm("errors.outdated")
          : t("errors.unknown")
        : null;

  // Se avisa una vez por cada respuesta del servidor. Solo depende de `state`: `t` cambia cuando la página se refresca
  // por otra acción (por ejemplo guardar la oferta) y volvería a avisar un error ya visto.
  const announce = useEffectEvent(() => {
    if (state.status === "success") {
      dialogRef.current?.close();
      notify(t("successToast"));
    } else if (alreadyApplied) {
      notify(t("errors.already_applied"));
    } else if (state.status !== "idle" && !dialogRef.current?.open) {
      // Si cerró el diálogo mientras se enviaba, el error no se vería en ningún lado: se avisa aparte.
      notify(errorText ?? t("errors.unknown"), "error");
    }
  });
  useEffect(() => {
    announce();
  }, [state]);

  // Desde el botón de la tarjeta (?postular=1): el diálogo ya se abre.
  useEffect(() => {
    if (autoOpen) dialogRef.current?.showModal();
  }, [autoOpen]);

  if (state.status === "success" || alreadyApplied) {
    return (
      <p role="status" className="text-sm text-primary">
        {alreadyApplied ? t("errors.already_applied") : t("success")}
      </p>
    );
  }

  // Atributos de HTML (Invoker Commands): el botón abre y cierra el diálogo aunque React todavía no
  // haya cargado (por ejemplo, en un celular lento). El onClick queda para los navegadores sin soporte.
  const opens = { commandfor: dialogId, command: "show-modal" };
  const closes = { commandfor: dialogId, command: "close" };
  const open = () => {
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
  };
  const fileNotReady = choice === "upload" && file !== "ok";

  return (
    <>
      <button type="button" {...opens} onClick={open} className={buttonVariants({ size: "lg", className: "w-full gap-2" })}>
        <Zap aria-hidden="true" className="size-4" />
        {t("apply")}
      </button>
      <dialog
        ref={dialogRef}
        id={dialogId}
        aria-labelledby={titleId}
        className="m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto w-[min(32rem,calc(100%-2rem))] rounded-2xl bg-card p-0 text-foreground shadow-soft-lg backdrop:bg-black/50"
      >
        {/*
          React vacía el formulario después de CADA respuesta del servidor, también si es un error (la oferta se cerró, el
          límite diario, un corte de red): se perdían las respuestas y el CV elegido. Se cancela ese reinicio. Al enviarse
          bien el formulario se reemplaza por el aviso, así que no hace falta vaciarlo.
        */}
        <form action={action} onReset={(event) => event.preventDefault()} className="flex flex-col gap-4 p-6">
          <input type="hidden" name="jobId" value={jobId} />
          <h2 id={titleId} className="text-xl font-semibold">
            {t("dialogTitle")}
          </h2>
          <p className="text-sm text-muted-foreground">{t(questions.length > 0 ? "dialogHint" : "dialogHintNoQuestions")}</p>
          <CvPicker
            storedCv={storedCv}
            choice={choice}
            // Al cambiar de opción el campo de archivo se desmonta: al volver está vacío, no con el archivo de antes.
            onChoice={(next) => {
              setChoice(next);
              setFile("none");
            }}
            file={file}
            onFile={setFile}
            serverProblem={cvProblem}
          />
          <Questions questions={questions} />
          {/*
            Lo que ve la persona, y aparte el aviso para el lector de pantalla, siempre montado: entre un resultado y el
            siguiente dice «Enviando…», así un segundo error idéntico se vuelve a anunciar. Mientras envía se oculta el
            error del intento anterior (sin que el diseño salte).
          */}
          <p aria-hidden="true" className={cn("text-sm text-destructive empty:hidden", pending && "invisible")}>
            {errorText}
          </p>
          <p role="status" className="sr-only">
            {pending ? t("sending") : errorText}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || fileNotReady}>
              {pending ? t("sending") : t("send")}
            </Button>
            <button type="button" {...closes} onClick={() => dialogRef.current?.close()} className={buttonVariants({ variant: "ghost" })}>
              {t("cancel")}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
