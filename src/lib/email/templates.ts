import { feedbackLabels } from "@/lib/applications/feedback";
import { REJECTION_REASON_COPY, type RejectionReason } from "@/lib/applications/reasons";
import { button, escapeHtml, layout, paragraph } from "./html";

/*
 * Plantillas de email. Cada una recibe datos tipados y devuelve asunto, HTML y texto plano,
 * en el idioma de quien lo recibe. Los textos de usuarios se escapan en html.ts.
 */
type Locale = "es" | "en";
export type RenderedEmail = { subject: string; html: string; text: string };

type ApplicationStatus = "in_review" | "shortlisted" | "interview" | "hired" | "rejected" | "no_response" | "job_closed";

export type EmailTemplates = {
  team_invitation: { companyName: string; inviterName: string; acceptUrl: string };
  application_status: {
    jobTitle: string;
    companyName: string;
    status: ApplicationStatus;
    message?: string | null;
    reason?: RejectionReason | null;
    /** Al finalizar la búsqueda: si se cubrió el puesto o se canceló. */
    endReason?: "filled" | "cancelled" | null;
    /** La devolución: lo que la empresa priorizó (habilidades tal cual; criterios como claves). */
    skills?: string[] | null;
    criteria?: string[] | null;
  };
  application_slow: { jobTitle: string; companyName: string };
  recruiter_reminder: { companyName: string; pending: number };
  recruiter_digest: { companyName: string; total: number; jobs: { title: string; count: number }[] };
  new_message: { senderName: string; request: boolean };
};

/** Cómo terminó la búsqueda, para quien se había postulado. */
const END_REASON_COPY: Record<Locale, Record<"filled" | "cancelled", string>> = {
  es: { filled: "La empresa cubrió el puesto.", cancelled: "La empresa canceló la búsqueda." },
  en: { filled: "The company filled the position.", cancelled: "The company cancelled the search." },
};

/** Cuántas ofertas se listan en el resumen; el resto se resume en "y N más". */
const DIGEST_MAX_JOBS = 5;

const STATUS_COPY: Record<Locale, Record<ApplicationStatus, string>> = {
  es: {
    in_review: "{company} está revisando tu postulación a {job}.",
    shortlisted: "¡Vas bien! {company} te preseleccionó para {job}: vas a estar entre quienes mira con más detalle.",
    interview: "¡Buenas noticias! {company} quiere entrevistarte para {job}. Te van a contactar con los detalles.",
    hired: "¡Felicitaciones! {company} te eligió para {job}.",
    rejected: "{company} cerró tu postulación a {job}: esta vez avanzan con otros perfiles.",
    no_response: "{company} no respondió tu postulación a {job} en 30 días, así que la cerramos para que no quedes esperando.",
    job_closed: "{company} finalizó la búsqueda de {job}, así que tu postulación se cerró. ¡Gracias por postularte!",
  },
  en: {
    in_review: "{company} is reviewing your application to {job}.",
    shortlisted: "Nice! {company} shortlisted you for {job}: you're among the people they'll look at more closely.",
    interview: "Good news! {company} wants to interview you for {job}. They'll contact you with the details.",
    hired: "Congratulations! {company} chose you for {job}.",
    rejected: "{company} closed your application to {job}: this time they're moving forward with other profiles.",
    no_response: "{company} didn't reply to your application to {job} in 30 days, so we closed it so you're not left waiting.",
    job_closed: "{company} ended the search for {job}, so your application was closed. Thanks for applying!",
  },
};
export type EmailTemplate = keyof EmailTemplates;

const renderers: { [K in EmailTemplate]: (locale: Locale, data: EmailTemplates[K]) => RenderedEmail } = {
  team_invitation(locale, { companyName, inviterName, acceptUrl }) {
    const copy =
      locale === "en"
        ? {
            subject: `Join ${companyName} on Pistaklero`,
            intro: `${inviterName} invited you to manage ${companyName}'s jobs on Pistaklero.`,
            cta: "Accept the invitation",
            note: "The invitation expires in 7 days. If you weren't expecting it, ignore this email.",
          }
        : {
            subject: `Sumate a ${companyName} en Pistaklero`,
            intro: `${inviterName} te invitó a gestionar las ofertas de ${companyName} en Pistaklero.`,
            cta: "Aceptar la invitación",
            note: "La invitación vence en 7 días. Si no la esperabas, ignorá este email.",
          };
    return {
      subject: copy.subject,
      html: layout({ lang: locale, title: copy.subject, body: [paragraph(copy.intro), button(acceptUrl, copy.cta), paragraph(copy.note, true)].join("") }),
      text: `${copy.intro}\n\n${copy.cta}: ${acceptUrl}\n\n${copy.note}`,
    };
  },
  application_slow(locale, { jobTitle, companyName }) {
    const copy =
      locale === "en"
        ? {
            subject: `${companyName} is taking longer than usual`,
            intro: `It's been 14 days without news about your application to ${jobTitle}. ${companyName} is taking longer than usual: don't put your search on hold. Your application is still open: we'll let you know as soon as there's news.`,
            cta: "View my applications",
          }
        : {
            subject: `${companyName} está demorando más de lo habitual`,
            intro: `Pasaron 14 días sin novedades de tu postulación a ${jobTitle}. ${companyName} está demorando más de lo habitual: no frenes tu búsqueda. Tu postulación sigue abierta: te avisamos apenas haya novedades.`,
            cta: "Ver mis postulaciones",
          };
    const url = applicationsUrl(locale);
    return {
      subject: copy.subject,
      html: layout({ lang: locale, title: copy.subject, body: paragraph(copy.intro) + button(url, copy.cta) }),
      text: `${copy.intro}\n\n${copy.cta}: ${url}`,
    };
  },
  recruiter_reminder(locale, { companyName, pending }) {
    const copy =
      locale === "en"
        ? {
            subject: `${pending} application(s) waiting for ${companyName}`,
            intro: `${pending} application(s) have been waiting for a reply for more than 7 days. People are counting on you: review them or close them with a message. On Pistaklero, how fast you reply is public.`,
            cta: "Review applications",
          }
        : {
            subject: `${pending} postulación(es) esperando a ${companyName}`,
            intro: `Hay ${pending} postulación(es) esperando respuesta hace más de 7 días. Del otro lado hay personas esperando: revisalas o cerralas con un mensaje. En Pistaklero, la velocidad de respuesta es pública.`,
            cta: "Revisar postulaciones",
          };
    const url = dashboardUrl(locale);
    return {
      subject: copy.subject,
      html: layout({ lang: locale, title: copy.subject, body: paragraph(copy.intro) + button(url, copy.cta) }),
      text: `${copy.intro}\n\n${copy.cta}: ${url}`,
    };
  },
  recruiter_digest(locale, { companyName, total, jobs }) {
    const shown = jobs.slice(0, DIGEST_MAX_JOBS);
    const rest = jobs.length - shown.length;
    const copy =
      locale === "en"
        ? {
            subject: total === 1 ? `1 new application at ${companyName}` : `${total} new applications at ${companyName}`,
            intro: "These are the applications from the last 24 hours:",
            line: (j: { title: string; count: number }) => `${j.title}: ${j.count}`,
            more: `and ${rest} more job(s)`,
            note: "Replying within 48 hours earns your company the \"Replies within 48 h\" badge.",
            cta: "Review applications",
            optOut: "You can turn off these summaries in Settings.",
          }
        : {
            subject: total === 1 ? `1 postulación nueva en ${companyName}` : `${total} postulaciones nuevas en ${companyName}`,
            intro: "Estas son las postulaciones de las últimas 24 horas:",
            line: (j: { title: string; count: number }) => `${j.title}: ${j.count}`,
            more: `y ${rest} oferta(s) más`,
            note: "Responder en menos de 48 horas le da a tu empresa el badge \"Responde en menos de 48 h\".",
            cta: "Revisar postulaciones",
            optOut: "Podés apagar estos resúmenes en Ajustes.",
          };
    const lines = [...shown.map(copy.line), ...(rest > 0 ? [copy.more] : [])];
    const list = `<ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`;
    const url = dashboardUrl(locale);
    return {
      subject: copy.subject,
      html: layout({
        lang: locale,
        title: copy.subject,
        body: [paragraph(copy.intro), list, paragraph(copy.note), button(url, copy.cta), paragraph(copy.optOut, true)].join(""),
      }),
      text: [copy.intro, ...lines.map((line) => `- ${line}`), "", copy.note, "", `${copy.cta}: ${url}`, "", copy.optOut].join("\n"),
    };
  },
  // Sin el texto del mensaje: se lee en el sitio (así un mail no sirve para estafas ni filtra nada).
  new_message(locale, { senderName, request }) {
    const name = senderName || (locale === "en" ? "Someone" : "Alguien");
    const copy =
      locale === "en"
        ? {
            subject: request ? `${name} wants to message you on Pistaklero` : `New message from ${name}`,
            intro: request ? `${name} sent you a message request. You can accept it or ignore it (they won't know).` : `${name} sent you a message.`,
            cta: "Open messages",
            optOut: "You can turn these emails off in Settings.",
          }
        : {
            subject: request ? `${name} quiere escribirte en Pistaklero` : `Mensaje nuevo de ${name}`,
            intro: request ? `${name} te mandó una solicitud de mensaje. Podés aceptarla o ignorarla (no se entera).` : `${name} te mandó un mensaje.`,
            cta: "Ver mensajes",
            optOut: "Podés apagar estos emails en Ajustes.",
          };
    const url = messagesUrl(locale);
    return {
      subject: copy.subject,
      html: layout({ lang: locale, title: copy.subject, body: [paragraph(copy.intro), button(url, copy.cta), paragraph(copy.optOut, true)].join("") }),
      text: [copy.intro, `${copy.cta}: ${url}`, copy.optOut].join("\n\n"),
    };
  },
  application_status(locale, { jobTitle, companyName, status, message, reason, endReason, skills, criteria }) {
    const intro = STATUS_COPY[locale][status].replace("{company}", companyName).replace("{job}", jobTitle);
    const subject = locale === "en" ? `Update on your application: ${jobTitle}` : `Novedades de tu postulación: ${jobTitle}`;
    const cta = locale === "en" ? "View my applications" : "Ver mis postulaciones";
    const messageLabel = locale === "en" ? `Message from ${companyName}:` : `Mensaje de ${companyName}:`;
    const url = applicationsUrl(locale);
    // El motivo (obligatorio al descartar): la devolución mínima, en palabras amables.
    const reasonText =
      reason && REJECTION_REASON_COPY[locale][reason]
        ? `${locale === "en" ? "Reason" : "Motivo"}: ${REJECTION_REASON_COPY[locale][reason]}`
        : endReason && END_REASON_COPY[locale][endReason]
          ? END_REASON_COPY[locale][endReason]
          : "";
    const prioritized = feedbackLabels(locale, skills ?? [], criteria ?? []);
    const prioritizedText = prioritized.length ? `${locale === "en" ? "What they prioritized" : "Lo que priorizaron"}: ${prioritized.join(", ")}.` : "";
    const body = [
      paragraph(intro),
      reasonText ? paragraph(reasonText) : "",
      prioritizedText ? paragraph(prioritizedText) : "",
      message ? paragraph(messageLabel, true) + paragraph(message) : "",
      button(url, cta),
    ].join("");
    return {
      subject,
      html: layout({ lang: locale, title: subject, body }),
      text: [intro, reasonText, prioritizedText, message ? `${messageLabel}\n${message}` : "", `${cta}: ${url}`].filter(Boolean).join("\n\n"),
    };
  },
};

export function messagesUrl(locale: Locale) {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3000";
  return `${base}/${locale}/${locale === "en" ? "messages" : "mensajes"}`;
}

export function dashboardUrl(locale: Locale) {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3000";
  return `${base}/${locale}/${locale === "en" ? "dashboard" : "panel"}`;
}

export function applicationsUrl(locale: Locale) {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3000";
  return `${base}/${locale}/${locale === "en" ? "my-applications" : "mis-postulaciones"}`;
}

export function isEmailTemplate(value: string): value is EmailTemplate {
  return value in renderers;
}

export function renderEmail<K extends EmailTemplate>(template: K, locale: Locale, data: EmailTemplates[K]): RenderedEmail {
  const email = renderers[template](locale, data);
  // Sin saltos de línea en el asunto: evita inyectar cabeceras con un nombre de empresa malicioso.
  return { ...email, subject: email.subject.replace(/[\r\n]+/g, " ").slice(0, 200) };
}
