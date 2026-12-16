import { CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/** En la tarjeta, en lugar del botón: ya se postuló (y lleva a Mis postulaciones). */
export function AppliedLink() {
  const t = useTranslations("Jobs.actions");
  return (
    <Link
      href="/my-applications"
      className="relative z-10 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-info/10 px-4 text-sm font-medium text-info"
    >
      <CircleCheck aria-hidden="true" className="size-4" />
      {t("applied")}
    </Link>
  );
}
