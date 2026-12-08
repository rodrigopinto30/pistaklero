import type { Area } from "@/lib/areas";

/*
 * Devolución al descartar (o al finalizar una búsqueda con el puesto cubierto): la empresa tilda qué
 * priorizó y con eso se arma un mensaje amable, en el idioma de la oferta, que después puede editar.
 * El mensaje habla de lo que la empresa buscaba, no de lo que "le faltó" a la persona.
 * Se usa en el navegador (el mensaje se arma mientras se tilda) y en el servidor (validación y email).
 */

export type FeedbackLanguage = "es" | "en";

/** Criterios comunes a cualquier puesto. Iguales a los de la base (applications.feedback_criteria). */
export const PROFILE_CRITERIA = ["experience", "leadership", "language", "education", "communication", "industry"] as const;
export const CONDITION_CRITERIA = ["location", "salary", "availability"] as const;
export const FEEDBACK_CRITERIA = [...PROFILE_CRITERIA, ...CONDITION_CRITERIA] as const;
export type FeedbackCriterion = (typeof FEEDBACK_CRITERIA)[number];

/** Entre 1 y 5 en total: alcanza para ser concreto sin convertirse en una lista de faltas. */
export const MAX_FEEDBACK = 5;

/** Con menos requisitos que esto en la oferta, se suman sugerencias del área. */
export const SUGGESTIONS_BELOW = 3;

export type Requirement = { name: string; years: number | null };

/** Habilidades típicas de cada área, para las ofertas con pocos requisitos cargados. */
export const AREA_SUGGESTIONS: Record<Area, Record<FeedbackLanguage, string[]>> = {
  technology: {
    es: ["JavaScript", "Python", "Java", "Bases de datos", "Cloud (AWS, Azure o GCP)", "Testing"],
    en: ["JavaScript", "Python", "Java", "Databases", "Cloud (AWS, Azure or GCP)", "Testing"],
  },
  data: {
    es: ["SQL", "Python", "Power BI", "Excel avanzado", "Estadística", "Visualización de datos"],
    en: ["SQL", "Python", "Power BI", "Advanced Excel", "Statistics", "Data visualization"],
  },
  design: {
    es: ["Figma", "Diseño UX", "Diseño UI", "Portfolio", "Prototipado", "Investigación con usuarios"],
    en: ["Figma", "UX design", "UI design", "Portfolio", "Prototyping", "User research"],
  },
  product: {
    es: ["Gestión de producto", "Metodologías ágiles", "Análisis de datos", "Roadmap", "Discovery", "Jira"],
    en: ["Product management", "Agile", "Data analysis", "Roadmap", "Discovery", "Jira"],
  },
  telecom: {
    es: ["Redes", "Fibra óptica", "Telefonía IP", "Radiofrecuencia", "Soporte técnico", "Cisco"],
    en: ["Networking", "Fiber optics", "VoIP", "Radio frequency", "Technical support", "Cisco"],
  },
  marketing: {
    es: ["Redes sociales", "Marketing digital", "SEO", "Redacción", "Google Ads", "Analítica web"],
    en: ["Social media", "Digital marketing", "SEO", "Copywriting", "Google Ads", "Web analytics"],
  },
  sales: {
    es: ["Negociación", "CRM", "Atención al cliente", "Prospección", "Cierre de ventas", "Ventas B2B"],
    en: ["Negotiation", "CRM", "Customer service", "Prospecting", "Closing deals", "B2B sales"],
  },
  admin_finance: {
    es: ["Excel avanzado", "Contabilidad", "Impuestos", "Facturación", "Análisis financiero", "ERP"],
    en: ["Advanced Excel", "Accounting", "Taxes", "Invoicing", "Financial analysis", "ERP"],
  },
  hr: {
    es: ["Reclutamiento", "Entrevistas", "Liquidación de sueldos", "Capacitación", "Clima laboral", "Legislación laboral"],
    en: ["Recruiting", "Interviewing", "Payroll", "Training", "Employee engagement", "Labor law"],
  },
  legal: {
    es: ["Derecho laboral", "Derecho comercial", "Contratos", "Compliance", "Litigios", "Derecho societario"],
    en: ["Labor law", "Commercial law", "Contracts", "Compliance", "Litigation", "Corporate law"],
  },
  logistics: {
    es: ["Gestión de stock", "Cadena de suministro", "Comercio exterior", "Distribución", "Excel", "SAP"],
    en: ["Inventory management", "Supply chain", "Foreign trade", "Distribution", "Excel", "SAP"],
  },
  engineering: {
    es: ["AutoCAD", "Gestión de proyectos", "Normas de seguridad", "Mantenimiento", "Control de calidad", "SolidWorks"],
    en: ["AutoCAD", "Project management", "Safety standards", "Maintenance", "Quality control", "SolidWorks"],
  },
  health: {
    es: ["Atención de pacientes", "Matrícula profesional", "Bioseguridad", "Historia clínica", "Guardias", "Primeros auxilios"],
    en: ["Patient care", "Professional license", "Biosafety", "Medical records", "On-call shifts", "First aid"],
  },
  education: {
    es: ["Planificación de clases", "Título docente", "Educación virtual", "Evaluación", "Inglés", "Manejo de grupos"],
    en: ["Lesson planning", "Teaching degree", "Online teaching", "Assessment", "English", "Classroom management"],
  },
  other: { es: [], en: [] },
};

/** Las sugerencias del área que no repiten un requisito de la oferta (solo si tiene pocos). */
export function suggestionsFor(area: string | null | undefined, language: FeedbackLanguage, requirements: Requirement[]): string[] {
  if (requirements.length >= SUGGESTIONS_BELOW || !area || !(area in AREA_SUGGESTIONS)) return [];
  const taken = new Set(requirements.map((r) => r.name.toLowerCase()));
  return AREA_SUGGESTIONS[area as Area][language].filter((name) => !taken.has(name.toLowerCase()));
}

/** Lo que se puede tildar como habilidad: los requisitos de la oferta y las sugerencias de su área. */
export function allowedSkills(area: string | null | undefined, language: FeedbackLanguage, requirements: Requirement[]): Set<string> {
  return new Set([...requirements.map((r) => r.name), ...suggestionsFor(area, language, requirements)]);
}

/** Cómo se nombra cada criterio (para la persona descartada y el email) y cómo entra en una frase. */
export const CRITERIA_COPY: Record<FeedbackLanguage, Record<FeedbackCriterion, { label: string; phrase: string }>> = {
  es: {
    experience: { label: "Años de experiencia", phrase: "más años de experiencia en roles similares" },
    leadership: { label: "Experiencia liderando equipos", phrase: "experiencia liderando equipos" },
    language: { label: "Nivel de idioma", phrase: "el nivel de idioma que pide el puesto" },
    education: { label: "Formación", phrase: "formación específica en el área" },
    communication: { label: "Comunicación", phrase: "habilidades de comunicación" },
    industry: { label: "Experiencia en la industria", phrase: "experiencia en la industria" },
    location: { label: "Ubicación o modalidad", phrase: "la ubicación y la modalidad de trabajo" },
    salary: { label: "Expectativas salariales", phrase: "las expectativas salariales" },
    availability: { label: "Disponibilidad para empezar", phrase: "la disponibilidad para empezar" },
  },
  en: {
    experience: { label: "Years of experience", phrase: "more years of experience in similar roles" },
    leadership: { label: "Experience leading teams", phrase: "experience leading teams" },
    language: { label: "Language level", phrase: "the language level the role requires" },
    education: { label: "Education", phrase: "specific education in the field" },
    communication: { label: "Communication", phrase: "communication skills" },
    industry: { label: "Industry experience", phrase: "experience in the industry" },
    location: { label: "Location or work mode", phrase: "location and work mode" },
    salary: { label: "Salary expectations", phrase: "salary expectations" },
    availability: { label: "Availability to start", phrase: "availability to start" },
  },
};

export type FeedbackMode = "reject" | "filled" | "cancelled";

const COPY = {
  es: {
    thanks: (job: string) => `¡Gracias por postularte a ${job}!`,
    reviewed: "Revisamos tu perfil con atención.",
    filled: "Te contamos que ya cubrimos el puesto.",
    cancelled: "Te contamos que decidimos cancelar esta búsqueda, así que el proceso no sigue. No tiene que ver con tu perfil.",
    skills: (list: string) => `Para este puesto priorizamos experiencia con ${list}.`,
    profileAfterSkills: (list: string) => `Además, buscábamos ${list}.`,
    profile: (list: string) => `Para este puesto priorizamos ${list}.`,
    conditionsAfter: (list: string) => `También tuvimos en cuenta ${list}.`,
    conditions: (list: string) => `Para este puesto tuvimos en cuenta ${list}.`,
    years: (n: number) => (n === 1 ? "al menos 1 año" : `al menos ${n} años`),
    closingReject: "En esta oportunidad avanzamos con perfiles más cercanos a eso, pero nos gustó conocerte: te deseamos mucha suerte en la búsqueda.",
    closingFilled: "Gracias por tu tiempo y tu interés: te deseamos mucha suerte en la búsqueda.",
  },
  en: {
    thanks: (job: string) => `Thank you for applying to ${job}!`,
    reviewed: "We reviewed your profile carefully.",
    filled: "We wanted to let you know that we've filled the position.",
    cancelled: "We wanted to let you know that we decided to cancel this search, so the process won't move forward. It has nothing to do with your profile.",
    skills: (list: string) => `For this role we prioritized experience with ${list}.`,
    profileAfterSkills: (list: string) => `We were also looking for ${list}.`,
    profile: (list: string) => `For this role we prioritized ${list}.`,
    conditionsAfter: (list: string) => `We also took into account ${list}.`,
    conditions: (list: string) => `For this role we took into account ${list}.`,
    years: (n: number) => (n === 1 ? "at least 1 year" : `at least ${n} years`),
    closingReject: "This time we moved forward with profiles closer to that, but it was great to get to know you: best of luck with your search.",
    closingFilled: "Thank you for your time and interest: best of luck with your search.",
  },
} as const;

function list(language: FeedbackLanguage, items: string[]) {
  return new Intl.ListFormat(language, { type: "conjunction" }).format(items);
}

/** El mensaje armado a partir de lo tildado, en el idioma de la oferta. */
export function feedbackMessage({
  mode,
  language,
  jobTitle,
  skills,
  criteria,
  requirements = [],
}: {
  mode: FeedbackMode;
  language: FeedbackLanguage;
  jobTitle: string;
  skills: string[];
  criteria: FeedbackCriterion[];
  /** Para sumar los años pedidos a cada requisito. */
  requirements?: Requirement[];
}): string {
  const c = COPY[language];
  const opening = [c.thanks(jobTitle), mode === "reject" ? c.reviewed : mode === "filled" ? c.filled : c.cancelled].join(" ");
  if (mode === "cancelled") return [opening, c.closingFilled].join("\n\n");

  const years = new Map(requirements.map((r) => [r.name, r.years]));
  const skillItems = skills.map((name) => {
    const n = years.get(name);
    return n ? `${name} (${c.years(n)})` : name;
  });
  const profile = criteria.filter((k): k is (typeof PROFILE_CRITERIA)[number] => (PROFILE_CRITERIA as readonly string[]).includes(k));
  const conditions = criteria.filter((k) => (CONDITION_CRITERIA as readonly string[]).includes(k));
  const phrase = (k: FeedbackCriterion) => CRITERIA_COPY[language][k].phrase;

  const sentences: string[] = [];
  if (skillItems.length) sentences.push(c.skills(list(language, skillItems)));
  if (profile.length) sentences.push((skillItems.length ? c.profileAfterSkills : c.profile)(list(language, profile.map(phrase))));
  if (conditions.length) sentences.push((sentences.length ? c.conditionsAfter : c.conditions)(list(language, conditions.map(phrase))));

  return [opening, sentences.join(" "), mode === "reject" ? c.closingReject : c.closingFilled].filter(Boolean).join("\n\n");
}

/** Las etiquetas de lo priorizado, para mostrarle a la persona (habilidades tal cual; criterios traducidos). */
export function feedbackLabels(language: FeedbackLanguage, skills: string[], criteria: string[]): string[] {
  return [
    ...skills,
    ...criteria.filter((k): k is FeedbackCriterion => k in CRITERIA_COPY[language]).map((k) => CRITERIA_COPY[language][k].label),
  ];
}
