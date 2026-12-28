"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useActionState, useEffect, useId, useRef, useState } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { notify } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import {
  type ChangePasswordState,
  type CodeState,
  type ResetRequestState,
  type ResetState,
  type SignInState,
  type SignUpState,
  changePassword,
  requestPasswordReset,
  resendEmailCode,
  resetPassword,
  signInWithPassword,
  signUpWithPassword,
  verifyEmailCode,
} from "@/lib/auth/password-actions";
import type { SignUpRole } from "@/lib/auth/sign-up";
import { PASSWORD_PROBLEMS, type PasswordProblem } from "@/lib/validation/auth";
import { NewPasswordFields, PasswordField } from "./password-input";

type ControlProps = { id: string; "aria-invalid": true | undefined; "aria-describedby": string | undefined };

/** Rótulo + control + ayuda + error, asociados con aria-describedby (WCAG 1.3.1 y 3.3.1). */
function AuthField({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: (props: ControlProps) => ReactNode }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": [errorId, hintId].filter(Boolean).join(" ") || undefined })}
      {hint && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Error general del formulario: se anuncia apenas aparece (WCAG 4.1.3). */
function FormAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm text-destructive empty:hidden">
      {children}
    </p>
  );
}

const isPasswordProblem = (code: string): code is PasswordProblem => (PASSWORD_PROBLEMS as readonly string[]).includes(code);

/** Después de un error, el foco va al primer campo inválido. */
function useFocusInvalid(state: { status: string }) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "error") ref.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [state]);
  return ref;
}

// ─── Ingresar ────────────────────────────────────────────────────────────────

export function SignInForm({ locale, next }: { locale: string; next: string }) {
  const t = useTranslations("Auth");
  const [state, action, pending] = useActionState<SignInState, FormData>(signInWithPassword, { status: "idle" });
  const formRef = useFocusInvalid(state);

  if (state.status === "confirm") return <VerifyCodeForm locale={locale} email={state.email} next={next} />;

  const error = state.status === "error" ? state : null;
  const emailError = error?.code === "invalid_email" ? t("errors.invalid_email") : null;
  const passwordError = error?.code === "missing_password" ? t("errors.missing_password") : null;
  const formError =
    error?.code === "rate_limited"
      ? t("errors.rate_limited", { minutes: error.minutes })
      : error && (error.code === "invalid_credentials" || error.code === "unknown")
        ? t(`errors.${error.code}`)
        : null;

  return (
    <form ref={formRef} action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={next} />
      <AuthField label={t("emailLabel")} error={emailError}>
        {(props) => (
          <Input
            {...props}
            name="email"
            type="email"
            autoComplete="username"
            inputMode="email"
            required
            defaultValue={error?.email}
          />
        )}
      </AuthField>
      <PasswordField label={t("passwordLabel")} name="password" autoComplete="current-password" error={passwordError} />
      <Link href="/forgot-password" className="-mt-2 inline-flex min-h-6 items-center self-start text-sm font-medium text-primary underline underline-offset-4">
        {t("forgot")}
      </Link>
      <FormAlert>{formError}</FormAlert>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? t("submitting") : t("submit")}
      </Button>
    </form>
  );
}

// ─── Crear la cuenta ─────────────────────────────────────────────────────────

export function SignUpForm({ locale, role, next }: { locale: string; role: SignUpRole; next?: string }) {
  const t = useTranslations("SignUp");
  const tAuth = useTranslations("Auth");
  const [state, action, pending] = useActionState<SignUpState, FormData>(signUpWithPassword, { status: "idle" });
  const formRef = useFocusInvalid(state);

  if (state.status === "verify") return <VerifyCodeForm locale={locale} email={state.email} role={role} next={next} fromSignUp />;

  const error = state.status === "error" ? state : null;
  const emailError = error?.code === "invalid_email" ? tAuth("errors.invalid_email") : null;
  const passwordProblem = error && isPasswordProblem(error.code) ? error.code : null;
  const formError =
    error?.code === "rate_limited" ? tAuth("errors.rate_limited", { minutes: error.minutes }) : error?.code === "unknown" ? tAuth("errors.unknown") : null;

  return (
    <form ref={formRef} action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <AuthField label={tAuth("emailLabel")} error={emailError}>
        {(props) => <Input {...props} name="email" type="email" autoComplete="username" inputMode="email" required defaultValue={error?.email} />}
      </AuthField>
      <NewPasswordFields label={tAuth("passwordLabel")} errorCode={passwordProblem} errorFrom={state} />
      <FormAlert>{formError}</FormAlert>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? t("submitting") : t("submit")}
      </Button>
    </form>
  );
}

// ─── Código de 6 dígitos ─────────────────────────────────────────────────────

const CODE_LENGTH = 6;

/**
 * El código de 6 dígitos, como en las apps de los bancos: un casillero por dígito con un guion debajo,
 * y el que toca escribir resaltado. Por dentro es un solo campo (invisible, encima de los casilleros):
 * así se puede pegar el código entero, el celular lo completa solo desde el mail o el SMS
 * (autocomplete="one-time-code") y los lectores de pantalla leen un campo normal con su rótulo.
 */
function CodeInput({ defaultValue, ...props }: ControlProps & { defaultValue?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(defaultValue ?? "");
  const [focused, setFocused] = useState(false);

  // Después de enviar, React vuelve el formulario a lo que trajo la respuesta (el código escrito si el
  // problema era otro, vacío si el código no servía): los casilleros muestran eso.
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const onReset = () => setTimeout(() => setValue(input.current?.value ?? ""), 0);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);

  const onInput = (event: React.FormEvent<HTMLInputElement>) => {
    const element = event.currentTarget;
    // Solo dígitos: al pegar "123 456" o "Código: 123456" queda 123456.
    const digits = element.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
    if (digits !== element.value) element.value = digits;
    setValue(digits);
  };

  const active = Math.min(value.length, CODE_LENGTH - 1);
  const invalid = Boolean(props["aria-invalid"]);
  return (
    <div className="relative">
      <input
        {...props}
        ref={input}
        defaultValue={defaultValue}
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={CODE_LENGTH}
        required
        onInput={onInput}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        // Encima de los casilleros y transparente: el clic, el pegado y el foco van al campo real.
        // text-base: en iPhone, con menos de 16 px el navegador hace zoom al enfocar.
        className="absolute inset-0 z-10 h-full w-full cursor-text text-base opacity-0"
      />
      <div aria-hidden="true" data-code-slots="" className="grid grid-cols-6 gap-2 sm:gap-3">
        {Array.from({ length: CODE_LENGTH }, (_, i) => {
          const digit = value[i];
          const current = focused && i === active;
          return (
            <div key={i} className={cn("flex h-16 flex-col items-center justify-end gap-2 rounded-xl pb-2 transition-colors", current && "bg-primary/5")}>
              <span className="relative flex h-9 items-center font-mono text-3xl font-semibold tabular-nums">
                {digit}
                {current && !digit && <span className="h-8 w-0.5 animate-caret rounded-full bg-primary" />}
              </span>
              <span
                className={cn(
                  "h-0.5 w-full max-w-10 rounded-full bg-input transition-[background-color,height]",
                  digit && "bg-foreground",
                  current && "h-[3px] bg-primary",
                  invalid && !current && "bg-destructive"
                )}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ResendCode({ email }: { email: string }) {
  const t = useTranslations("Code");
  const tAuth = useTranslations("Auth");
  const [state, action, pending] = useActionState<CodeState, FormData>(resendEmailCode, { status: "idle" });
  useEffect(() => {
    if (state.status === "resent") notify(t("resent"));
  }, [state, t]);
  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="email" value={email} />
      <Button type="submit" variant="ghost" disabled={pending} className="self-start">
        {t("resend")}
      </Button>
      {state.status === "error" && state.code === "rate_limited" && <FormAlert>{tAuth("errors.rate_limited", { minutes: state.minutes })}</FormAlert>}
    </form>
  );
}

/** Confirmar el email con el código (al crear la cuenta, o al ingresar si nunca se confirmó). */
export function VerifyCodeForm({ locale, email, role, next, fromSignUp = false }: { locale: string; email: string; role?: SignUpRole; next?: string; fromSignUp?: boolean }) {
  const t = useTranslations("Code");
  const tAuth = useTranslations("Auth");
  const [state, action, pending] = useActionState<CodeState, FormData>(verifyEmailCode, { status: "idle" });
  const formRef = useFocusInvalid(state);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // La pantalla cambia sin navegar: el foco va al título para que se anuncie (WCAG 2.4.3).
  useEffect(() => headingRef.current?.focus(), []);

  const error = state.status === "error" ? state : null;
  const codeError = error?.code === "invalid_code" ? t("errors.invalid_code") : null;
  const formError =
    error?.code === "rate_limited" ? tAuth("errors.rate_limited", { minutes: error.minutes }) : error?.code === "unknown" ? tAuth("errors.unknown") : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
          {t("title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("body", { email })}</p>
      </div>
      <form ref={formRef} action={action} noValidate className="flex flex-col gap-4">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="email" value={email} />
        {role && <input type="hidden" name="role" value={role} />}
        {next && <input type="hidden" name="next" value={next} />}
        <AuthField label={t("label")} error={codeError}>
          {(props) => <CodeInput {...props} />}
        </AuthField>
        <FormAlert>{formError}</FormAlert>
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? t("submitting") : t("submit")}
        </Button>
      </form>
      <ResendCode email={email} />
      {fromSignUp && (
        <p className="text-sm text-muted-foreground">
          {t("alreadyHadAccount")}{" "}
          {/* Ya sabía a dónde iba (un perfil, un empleo…): ingresar con la cuenta que ya tenía no lo pierde. */}
          <Link href={{ pathname: "/sign-in", query: next ? { next } : {} }} className="font-medium text-primary underline underline-offset-4">
            {t("signIn")}
          </Link>{" "}
          ·{" "}
          <Link href="/forgot-password" className="font-medium text-primary underline underline-offset-4">
            {t("forgot")}
          </Link>
        </p>
      )}
    </div>
  );
}

// ─── Recuperar la contraseña ─────────────────────────────────────────────────

export function ForgotPasswordForm({ locale }: { locale: string }) {
  const t = useTranslations("Password");
  const tAuth = useTranslations("Auth");
  const [request, requestAction, requesting] = useActionState<ResetRequestState, FormData>(requestPasswordReset, { status: "idle" });
  const requestRef = useFocusInvalid(request);

  if (request.status === "sent") return <ResetPasswordForm locale={locale} email={request.email} />;

  const error = request.status === "error" ? request : null;
  return (
    <form ref={requestRef} action={requestAction} noValidate className="flex flex-col gap-4">
      <AuthField label={tAuth("emailLabel")} error={error?.code === "invalid_email" ? tAuth("errors.invalid_email") : null}>
        {(props) => <Input {...props} name="email" type="email" autoComplete="username" inputMode="email" required defaultValue={error?.email} />}
      </AuthField>
      <FormAlert>{error?.code === "rate_limited" ? tAuth("errors.rate_limited", { minutes: error.minutes }) : null}</FormAlert>
      <Button type="submit" size="lg" disabled={requesting}>
        {requesting ? tAuth("sending") : t("send")}
      </Button>
    </form>
  );
}

function ResetPasswordForm({ locale, email }: { locale: string; email: string }) {
  const t = useTranslations("Password");
  const tCode = useTranslations("Code");
  const tAuth = useTranslations("Auth");
  const [state, action, pending] = useActionState<ResetState, FormData>(resetPassword, { status: "idle" });
  const formRef = useFocusInvalid(state);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  const error = state.status === "error" ? state : null;
  const codeError = error?.code === "invalid_code" ? tCode("errors.invalid_code") : null;
  const passwordProblem = error && isPasswordProblem(error.code) ? error.code : null;
  const formError =
    error?.code === "rate_limited" ? tAuth("errors.rate_limited", { minutes: error.minutes }) : error?.code === "unknown" ? tAuth("errors.unknown") : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
          {tCode("title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("codeSent", { email })}</p>
      </div>
      <form ref={formRef} action={action} noValidate className="flex flex-col gap-4">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="email" value={email} />
        {/* Para que el gestor de contraseñas asocie la nueva a esta cuenta. */}
        <input type="text" name="username" value={email} autoComplete="username" readOnly hidden />
        <AuthField label={tCode("label")} error={codeError}>
          {(props) => <CodeInput {...props} defaultValue={error?.typedCode} />}
        </AuthField>
        <NewPasswordFields label={t("newPassword")} errorCode={passwordProblem} errorFrom={state} />
        <FormAlert>{formError}</FormAlert>
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? t("saving") : t("save")}
        </Button>
      </form>
    </div>
  );
}

// ─── Cambiar la contraseña (Ajustes) ─────────────────────────────────────────

export function ChangePasswordForm({ email }: { email: string }) {
  const t = useTranslations("Password");
  const tAuth = useTranslations("Auth");
  const tToasts = useTranslations("Toasts");
  const [state, action] = useActionState<ChangePasswordState, FormData>(changePassword, { status: "idle" });
  const formRef = useFocusInvalid(state);
  const savedAt = state.status === "success" ? state.savedAt : null;

  useEffect(() => {
    if (!savedAt) return;
    notify(tToasts("passwordChanged"));
    formRef.current?.reset();
  }, [savedAt, tToasts, formRef]);

  const error = state.status === "error" ? state : null;
  const currentError =
    error?.code === "wrong_current" ? t("change.errors.wrong_current") : error?.code === "missing_current" ? t("change.errors.missing_current") : null;
  const passwordProblem = error && isPasswordProblem(error.code) ? error.code : null;
  const formError =
    error?.code === "rate_limited" ? tAuth("errors.rate_limited", { minutes: error.minutes }) : error?.code === "unknown" ? tAuth("errors.unknown") : null;

  return (
    <form ref={formRef} action={action} noValidate className="flex max-w-sm flex-col gap-4">
      <input type="text" name="username" value={email} autoComplete="username" readOnly hidden />
      <PasswordField label={t("change.current")} name="current_password" autoComplete="current-password" error={currentError} />
      <NewPasswordFields label={t("newPassword")} errorCode={passwordProblem} errorFrom={state} />
      <FormAlert>{formError}</FormAlert>
      {/* Inactivo hasta escribir algo (como los demás "Guardar"). */}
      <SubmitButton label={t("change.submit")} />
      <p className="text-sm text-muted-foreground">
        {t("change.noPassword")}{" "}
        <Link href="/forgot-password" className="font-medium text-primary underline underline-offset-4">
          {t("change.noPasswordLink")}
        </Link>
      </p>
    </form>
  );
}
