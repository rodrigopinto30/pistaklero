/** Motivos para descartar una postulación (obligatorio elegir uno). Iguales al enum de la base. */
export const REJECTION_REASONS = ["experience", "skills", "other_profile", "location", "salary", "filled"] as const;
export type RejectionReason = (typeof REJECTION_REASONS)[number];

/** Cómo lo lee la persona descartada (en el email; en el sitio sale de los mensajes traducidos). */
export const REJECTION_REASON_COPY: Record<"es" | "en", Record<RejectionReason, string>> = {
  es: {
    experience: "Buscan más experiencia para este puesto.",
    skills: "Buscan otras habilidades o tecnologías.",
    other_profile: "Avanzaron con perfiles más cercanos a lo que necesitan.",
    location: "La ubicación o la modalidad no coinciden.",
    salary: "Las expectativas salariales no coinciden.",
    filled: "El puesto ya se cubrió.",
  },
  en: {
    experience: "They're looking for more experience for this role.",
    skills: "They're looking for other skills or technologies.",
    other_profile: "They moved forward with profiles closer to what they need.",
    location: "The location or work mode doesn't match.",
    salary: "Salary expectations don't match.",
    filled: "The position has already been filled.",
  },
};
