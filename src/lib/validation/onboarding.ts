import { z } from "zod";
import { areasSchema } from "@/lib/areas";
import { personNameSchema } from "./person";

/** Acepta "acme.com" o "https://acme.com" y devuelve siempre una URL https. Vacío = sin sitio. */
export const optionalHttpsUrl = z
  .string()
  .trim()
  .max(200)
  .transform((value) => {
    if (value === "") return undefined;
    return /^https?:\/\//i.test(value) ? value.replace(/^http:/i, "https:") : `https://${value}`;
  })
  .pipe(z.url({ protocol: /^https$/, hostname: z.regexes.domain, error: "invalid_url" }).optional());

export const candidateOnboardingSchema = personNameSchema.extend({
  role: z.literal("candidate"),
  headline: z.string().trim().max(100),
  areas: areasSchema,
});

export const recruiterOnboardingSchema = personNameSchema.extend({
  role: z.literal("recruiter"),
  companyName: z.string().trim().min(2).max(80),
  websiteUrl: optionalHttpsUrl,
});

export const onboardingSchema = z.discriminatedUnion("role", [
  candidateOnboardingSchema,
  recruiterOnboardingSchema,
]);

export type OnboardingField = "role" | "firstName" | "middleName" | "lastName" | "headline" | "areas" | "companyName" | "websiteUrl";
