"use client";

import { FileText, Loader2, Trash2, Upload } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type ChangeEvent, useActionState, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { ConfirmButton } from "@/components/confirm-button";
import { Button } from "@/components/ui/button";
import { checkCvFile, type CvFileCheck } from "@/lib/cv-import/file";
import { removeMyCv, type UploadCvState, uploadMyCv } from "../stored-cv-actions";

/**
 * "Mi CV": el PDF que descargan las empresas donde la persona se postula (siempre el actual). Se
 * reemplaza o se borra cuando quiera; sin CV guardado, las empresas descargan el armado con el perfil.
 */
export function StoredCv({ saved }: { saved: { fileName: string; uploadedAt: string } | null }) {
  const t = useTranslations("Profile.storedCv");
  const tCv = useTranslations("CvImport");
  const tConfirm = useTranslations("Confirm");
  const format = useFormatter();
  const [state, action] = useActionState<UploadCvState, FormData>(uploadMyCv, { status: "idle" });
  const [file, setFile] = useState<"none" | "checking" | CvFileCheck>("none");
  const choice = useRef(0);
  const id = useId();

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.currentTarget.files?.[0];
    const current = ++choice.current;
    if (!chosen) return setFile("none");
    setFile("checking");
    const result = await checkCvFile(chosen);
    if (choice.current === current) setFile(result);
  };
  const problem = file === "not_pdf" || file === "too_large" || file === "too_many_pages" ? file : null;
  const serverProblem = state.status === "error" ? state.code : null;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t(saved ? "hintSaved" : "hintEmpty")}</p>

      {saved && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted/50 p-3">
          <FileText aria-hidden="true" className="size-5 shrink-0 text-primary" />
          <div className="flex min-w-0 flex-1 flex-col">
            <a href="/api/me/cv/file" target="_blank" rel="noopener" className="truncate text-sm font-medium underline-offset-4 hover:underline">
              {saved.fileName}
              <span className="sr-only"> {t("newTab")}</span>
            </a>
            <span className="text-xs text-muted-foreground">{t("uploadedOn", { date: format.dateTime(new Date(saved.uploadedAt), { dateStyle: "medium" }) })}</span>
          </div>
          <form action={removeMyCv}>
            <ConfirmButton
              variant="destructive"
              size="icon-sm"
              ariaLabel={t("remove")}
              title={tConfirm("removeMyCv.title")}
              description={tConfirm("removeMyCv.description")}
              confirmLabel={tConfirm("delete")}
            >
              <Trash2 aria-hidden="true" />
            </ConfirmButton>
          </form>
        </div>
      )}

      {/* Después de guardar, React vacía el formulario: el botón vuelve a quedar desactivado. */}
      <form action={action} onReset={() => setFile("none")} className="flex flex-col gap-3">
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-file`} className="text-sm font-medium">
            {t(saved ? "replace" : "file")}
          </label>
          <input
            id={`${id}-file`}
            name="cv"
            type="file"
            accept="application/pdf,.pdf"
            required
            onChange={choose}
            aria-invalid={problem || serverProblem ? true : undefined}
            aria-describedby={problem || serverProblem ? `${id}-problem` : undefined}
            className="text-sm file:mr-3 file:h-10 file:cursor-pointer file:rounded-full file:border-0 file:bg-action file:px-4 file:text-sm file:font-medium file:text-action-foreground hover:file:bg-action-hover"
          />
          {(problem || serverProblem) && (
            <p id={`${id}-problem`} role="alert" className="text-sm text-destructive">
              {problem
                ? tCv(`errors.${problem}`)
                : serverProblem === "no_file"
                  ? t("noFile")
                  : serverProblem === "failed" || !serverProblem
                    ? t("failed")
                    : tCv(`errors.${serverProblem}`)}
            </p>
          )}
        </div>
        <SaveButton ready={file === "ok"} label={t(saved ? "replaceButton" : "save")} />
      </form>
    </div>
  );
}

function SaveButton({ ready, label }: { ready: boolean; label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="outline" disabled={!ready || pending} aria-busy={pending || undefined} className="w-fit">
      {pending ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <Upload aria-hidden="true" />}
      {label}
    </Button>
  );
}
