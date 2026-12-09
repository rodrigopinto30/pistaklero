import { COUNTRY_CODES, LANGUAGE_CODES } from "@/lib/geo";
import { type CandidateLanguage, LANGUAGE_LEVELS, MAX_LANGUAGES } from "@/lib/languages";
import { optionalHttpsUrl } from "@/lib/validation/onboarding";
import type { AchievementContext } from "@/lib/validation/profile";
import type { ExtractedCv } from "./schema";

/** Cuántos de cada cosa admite el perfil (los mismos topes que la base). */
export const CV_LIMITS = { experience: 20, education: 10, certification: 20, project: 12, achievement: 10, skills: 30 } as const;

export type CvExperience = { title: string; companyName: string; startDate: string; endDate: string; current: boolean; description: string };
export type CvEducation = { degree: string; institution: string; startDate: string; endDate: string; current: boolean };
export type CvCertification = { name: string; issuer: string; issuedOn: string; credentialUrl: string };
export type CvProject = { title: string; description: string; url: string; repoUrl: string };
export type CvAchievement = { title: string; context: AchievementContext; description: string; result: string; achievedOn: string; url: string };

/** Los datos del CV ya limpios, con los nombres de campo de los formularios del perfil. */
export type CvPrefill = {
  basics: { headline: string; bio: string; country: string; city: string; githubUrl: string; linkedinUrl: string; websiteUrl: string };
  languages: CandidateLanguage[];
  skills: { id: string; name: string }[];
  experience: CvExperience[];
  education: CvEducation[];
  certification: CvCertification[];
  project: CvProject[];
  achievement: CvAchievement[];
};

export type SkillCatalogEntry = { id: string; name_es: string; name_en: string };

/** Recorta en el último espacio antes del tope (sin cortar palabras), sin espacios sobrantes. */
export function clip(text: string | null | undefined, max: number) {
  const clean = (text ?? "").replace(/\r\n?/g, "\n").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd();
}

/** "2024-03" → "2024-03-01"; "2024" → "2024-01-01"; una fecha completa queda igual; lo demás, vacío. */
export function cvDate(value: string | null | undefined) {
  const text = (value ?? "").trim();
  const match = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(text);
  if (!match) return "";
  const [, year, month = "01", day = "01"] = match;
  const iso = `${year}-${month}-${day}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(iso) && Number(year) >= 1950 ? iso : "";
}

/** Un enlace https válido (como lo pide el perfil), o vacío. */
export function cvUrl(value: string | null | undefined) {
  const parsed = optionalHttpsUrl.safeParse(value ?? "");
  return parsed.success ? (parsed.data ?? "") : "";
}

/** Para comparar nombres sin importar mayúsculas, tildes ni signos ("Node.js" = "nodejs"). */
export function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9+#]/g, "");
}

/**
 * Limpia lo que leyó Claude: largos y topes del perfil, fechas ISO, enlaces https, país e idiomas de
 * las listas del sitio, y habilidades solo si están en el catálogo. Lo que no se puede usar se descarta.
 */
export function normalizeCv(cv: ExtractedCv, catalog: SkillCatalogEntry[], locale: string): CvPrefill {
  const country = (cv.country ?? "").trim().toUpperCase();
  const seenLanguages = new Set<string>();
  const languages = cv.languages.flatMap((language) => {
    const code = language.code.trim().toLowerCase();
    if (!(LANGUAGE_CODES as readonly string[]).includes(code) || seenLanguages.has(code)) return [];
    seenLanguages.add(code);
    return [{ code, level: language.level && (LANGUAGE_LEVELS as readonly string[]).includes(language.level) ? language.level : null }];
  });

  const byName = new Map<string, SkillCatalogEntry>();
  for (const skill of catalog) {
    byName.set(fold(skill.name_en), skill);
    byName.set(fold(skill.name_es), skill);
  }
  const skills = new Map<string, { id: string; name: string }>();
  for (const name of cv.skills) {
    const match = byName.get(fold(name));
    if (match && !skills.has(match.id)) skills.set(match.id, { id: match.id, name: locale === "en" ? match.name_en : match.name_es });
  }

  const period = (start: string | null, end: string | null, current: boolean) => ({
    startDate: cvDate(start),
    endDate: current ? "" : cvDate(end),
    current,
  });

  return {
    basics: {
      headline: clip(cv.headline, 100),
      bio: clip(cv.bio, 500),
      country: (COUNTRY_CODES as readonly string[]).includes(country) ? country : "",
      city: clip(cv.city, 80),
      githubUrl: cvUrl(cv.githubUrl),
      linkedinUrl: cvUrl(cv.linkedinUrl),
      websiteUrl: cvUrl(cv.websiteUrl),
    },
    languages: languages.slice(0, MAX_LANGUAGES),
    skills: [...skills.values()].slice(0, CV_LIMITS.skills),
    experience: cv.experiences
      .map((e) => ({ title: clip(e.title, 80), companyName: clip(e.company, 80), ...period(e.startDate, e.endDate, e.current), description: clip(e.description, 1000) }))
      .filter((e) => e.title && e.companyName)
      .slice(0, CV_LIMITS.experience),
    education: cv.education
      .map((e) => ({ degree: clip(e.degree, 120), institution: clip(e.institution, 120), ...period(e.startDate, e.endDate, e.current) }))
      .filter((e) => e.degree && e.institution)
      .slice(0, CV_LIMITS.education),
    certification: cv.certifications
      .map((c) => ({ name: clip(c.name, 120), issuer: clip(c.issuer, 120), issuedOn: cvDate(c.issuedOn), credentialUrl: cvUrl(c.credentialUrl) }))
      .filter((c) => c.name)
      .slice(0, CV_LIMITS.certification),
    project: cv.projects
      .map((p) => ({ title: clip(p.title, 80), description: clip(p.description, 500), url: cvUrl(p.url), repoUrl: cvUrl(p.repoUrl) }))
      .filter((p) => p.title)
      .slice(0, CV_LIMITS.project),
    achievement: cv.achievements
      .map((a) => ({
        title: clip(a.title, 120),
        context: a.context,
        description: clip(a.description, 500),
        result: clip(a.result, 200),
        achievedOn: cvDate(a.date),
        url: cvUrl(a.url),
      }))
      .filter((a) => a.title && a.description)
      .slice(0, CV_LIMITS.achievement),
  };
}

/** Lo que ya tiene el perfil, para no repetirlo al agregar desde el CV. */
export type CurrentProfile = {
  basics: CvPrefill["basics"];
  languages: string[];
  skillIds: string[];
  experience: { title: string; companyName: string }[];
  education: { degree: string; institution: string }[];
  certification: { name: string }[];
  project: { title: string }[];
  achievement: { title: string }[];
};

/**
 * Lo que el CV agrega a un perfil que ya tiene datos: solo los campos básicos vacíos y las entradas
 * que todavía no están (misma experiencia = mismo puesto y empresa). Nada de lo cargado se pisa.
 */
export function missingFromProfile(cv: CvPrefill, current: CurrentProfile): CvPrefill {
  const basics = Object.fromEntries(
    Object.entries(cv.basics).map(([field, value]) => [field, current.basics[field as keyof CvPrefill["basics"]] ? "" : value])
  ) as CvPrefill["basics"];
  const has = (list: string[], key: string) => list.includes(key);
  const experienceKeys = current.experience.map((e) => fold(e.title) + "|" + fold(e.companyName));
  const educationKeys = current.education.map((e) => fold(e.degree) + "|" + fold(e.institution));
  const certificationKeys = current.certification.map((c) => fold(c.name));
  const projectKeys = current.project.map((p) => fold(p.title));
  const achievementKeys = current.achievement.map((a) => fold(a.title));
  const room = (limit: number, used: number) => Math.max(0, limit - used);

  return {
    basics,
    languages: cv.languages.filter((l) => !current.languages.includes(l.code)).slice(0, room(MAX_LANGUAGES, current.languages.length)),
    skills: cv.skills.filter((s) => !current.skillIds.includes(s.id)).slice(0, room(CV_LIMITS.skills, current.skillIds.length)),
    experience: cv.experience
      .filter((e) => !has(experienceKeys, fold(e.title) + "|" + fold(e.companyName)))
      .slice(0, room(CV_LIMITS.experience, current.experience.length)),
    education: cv.education
      .filter((e) => !has(educationKeys, fold(e.degree) + "|" + fold(e.institution)))
      .slice(0, room(CV_LIMITS.education, current.education.length)),
    certification: cv.certification.filter((c) => !has(certificationKeys, fold(c.name))).slice(0, room(CV_LIMITS.certification, current.certification.length)),
    project: cv.project.filter((p) => !has(projectKeys, fold(p.title))).slice(0, room(CV_LIMITS.project, current.project.length)),
    achievement: cv.achievement
      .filter((a) => !has(achievementKeys, fold(a.title)))
      .slice(0, room(CV_LIMITS.achievement, current.achievement.length)),
  };
}

/** ¿El CV trajo algo para agregar? */
export function hasAnything(cv: CvPrefill) {
  return (
    Object.values(cv.basics).some(Boolean) ||
    [cv.languages, cv.skills, cv.experience, cv.education, cv.certification, cv.project, cv.achievement].some((list) => list.length > 0)
  );
}
