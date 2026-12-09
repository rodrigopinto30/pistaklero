import { z } from "zod";
import { LANGUAGE_LEVELS } from "@/lib/languages";
import { ACHIEVEMENT_CONTEXTS } from "@/lib/validation/profile";

/**
 * Lo que devuelve Claude al leer un CV. Es solo una propuesta: normalize.ts lo limpia (fechas, enlaces,
 * largos, países, idiomas, habilidades del catálogo) y la persona lo revisa antes de guardar.
 */
const date = z.string().nullable();
export const extractedCvSchema = z.object({
  isCv: z.boolean(),
  headline: z.string().nullable(),
  bio: z.string().nullable(),
  country: z.string().nullable(),
  city: z.string().nullable(),
  githubUrl: z.string().nullable(),
  linkedinUrl: z.string().nullable(),
  websiteUrl: z.string().nullable(),
  languages: z.array(z.object({ code: z.string(), level: z.enum(LANGUAGE_LEVELS).nullable() })),
  skills: z.array(z.string()),
  experiences: z.array(
    z.object({ title: z.string(), company: z.string(), startDate: date, endDate: date, current: z.boolean(), description: z.string().nullable() })
  ),
  education: z.array(z.object({ degree: z.string(), institution: z.string(), startDate: date, endDate: date, current: z.boolean() })),
  certifications: z.array(z.object({ name: z.string(), issuer: z.string().nullable(), issuedOn: date, credentialUrl: z.string().nullable() })),
  projects: z.array(z.object({ title: z.string(), description: z.string().nullable(), url: z.string().nullable(), repoUrl: z.string().nullable() })),
  achievements: z.array(
    z.object({ title: z.string(), context: z.enum(ACHIEVEMENT_CONTEXTS), description: z.string(), result: z.string().nullable(), date, url: z.string().nullable() })
  ),
});
export type ExtractedCv = z.infer<typeof extractedCvSchema>;
