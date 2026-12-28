import { Plus } from "lucide-react";
import { BrandMark } from "@/components/brand/brand-mark";
import { getLocale, getTranslations } from "next-intl/server";
import { AccountWatcher } from "@/components/account/account-watcher";
import { HeaderHeight } from "@/components/header/header-height";
import { CommandPalette, type PaletteLink } from "@/components/command-palette";
import { SearchBar } from "@/components/header/search-bar";
import { SectionTabs } from "@/components/header/section-tabs";
import { NotificationBell } from "@/components/header/notification-bell";
import { MessagesLink } from "@/components/header/messages-link";
import { CalendarButton } from "@/components/header/calendar-button";
import { SalaryCalculator } from "@/components/header/salary-calculator";
import { CALENDAR_ENABLED } from "@/lib/calendar/enabled";
import { SALARY_CALCULATOR_ENABLED } from "@/lib/salary-calculator";
import { type MenuEntry, UserMenu } from "@/components/header/user-menu";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentPerson, getCurrentProfile, getCurrentUser } from "@/lib/auth/session";
import { countryOptions } from "@/lib/geo";
import { avatarUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { Tip } from "@/components/tip";
import { DARK_MODE_ENABLED } from "@/lib/theme/theme";
import { Link } from "@/i18n/navigation";

/**
 * Encabezado, al estilo de Airbnb: el logo, las tres secciones al centro y la cuenta a la derecha;
 * abajo, el buscador (siempre visible) con sus filtros. Queda fijo arriba al hacer scroll.
 */
export async function SiteHeader() {
  const locale = await getLocale();
  const t = await getTranslations("Layout");
  const tAuth = await getTranslations("Auth");
  const tPalette = await getTranslations("CommandPalette");
  const user = await getCurrentUser();
  const profile = user ? await getCurrentProfile() : null;
  const person = user ? await getCurrentPerson() : null;
  // La campana arranca con el número del servidor y después se actualiza sola.
  const unreadNotifications = profile ? ((await (await createClient()).rpc("unread_notifications_count")).data ?? 0) : 0;
  // Con el encabezado a la vista, lo que le llegó queda "entregado" (dos tildes para quien lo mandó).
  const unreadMessages = profile ? ((await (await createClient()).rpc("check_messages")).data ?? 0) : 0;

  // Accesos de la cuenta (menú) según el rol. La búsqueda rápida (Ctrl+K) suma las secciones.
  // El admin tiene todo lo de una empresa (la oficial, Pistaklero) además del panel de moderación.
  const actsAsCompany = profile?.role === "recruiter" || profile?.role === "admin";
  // La calculadora es para quien busca trabajo (con o sin cuenta); las empresas no la ven.
  const showCalculator = SALARY_CALCULATOR_ENABLED && !actsAsCompany;
  // El calendario es para cualquier cuenta con sesión (mientras esté habilitado).
  const showCalendar = CALENDAR_ENABLED && Boolean(profile);
  const entries: MenuEntry[] = [];
  if (profile?.role === "candidate") {
    entries.push(
      { href: "/profile", label: t("myProfile"), icon: "profile" },
      { href: "/my-applications", label: t("myApplications"), icon: "applications" }
    );
  } else if (actsAsCompany) {
    if (profile?.role === "admin") {
      entries.push({ href: "/admin", label: t("admin"), icon: "admin" }, { href: "/admin/import", label: tPalette("import"), icon: "import" });
    }
    entries.push(
      { href: "/dashboard", label: t("dashboard"), icon: "dashboard" },
      { href: "/dashboard/jobs", label: t("myJobs"), icon: "jobs" },
      { href: "/dashboard/company", label: t("myCompany"), icon: "company" },
      { href: "/dashboard/team", label: tPalette("team"), icon: "team" }
    );
  }
  if (profile) {
    entries.push(
      { href: "/saved", label: t("saved"), icon: "saved" },
      { href: "/my-posts", label: t("myPosts"), icon: "posts" },
      { href: "/settings", label: t("settings"), icon: "settings" }
    );
  }

  const paletteLinks: PaletteLink[] = [
    { href: "/", label: tPalette("home") },
    { href: "/companies", label: t("companies") },
    { href: "/posts", label: t("posts") },
    { href: "/talent", label: t("talent") },
    ...entries.map(({ href, label }) => ({ href, label })),
    ...(actsAsCompany ? [{ href: "/dashboard/jobs/new" as const, label: tPalette("newJob") }] : []),
  ];
  if (!user) paletteLinks.push({ href: "/sign-in", label: tAuth("signIn") }, { href: "/sign-up", label: tAuth("createAccount") });

  return (
    <header className="sticky top-0 z-40 bg-background/95 shadow-header backdrop-blur-md supports-[backdrop-filter]:bg-background/85">
      <AccountWatcher />
      <HeaderHeight />
      {profile?.suspended_at && (
        <p role="alert" className="bg-destructive/10 px-4 py-2 text-center text-sm text-destructive">
          {t("suspended")}
        </p>
      )}
      {/* A todo el ancho, como Airbnb: el logo pegado a la izquierda, la cuenta a la derecha y las pestañas
          en el centro exacto (la grilla de tres columnas las centra aunque los costados midan distinto). */}
      <div className="w-full px-4 sm:px-6 lg:px-10">
        <div className="flex min-h-16 items-center gap-3 lg:grid lg:grid-cols-[1fr_auto_1fr]">
          <Link href="/" data-home-link aria-label={t("homeLink")} className="flex items-center gap-2 justify-self-start rounded-md text-xl font-semibold tracking-tight">
            <BrandMark />
            {/* En un celular angosto, las empresas (que tienen además el botón de publicar) ven solo la marca: si no, el grupo de la
                derecha no entra. Con el calendario (un ícono más) pasa por debajo de 430 px; sin él, por debajo de 369 px, que es
                donde el grupo deja de conservar su margen y a 350 px o menos aparece scroll horizontal. */}
            <span className={cn(actsAsCompany && (showCalendar ? "max-[430px]:sr-only" : "max-[368px]:sr-only"))}>
              Pista<span className="text-primary">klero</span>
            </span>
          </Link>
          <SectionTabs className="hidden lg:block" />
          <div className={cn("ml-auto flex items-center justify-self-end", showCalculator ? "gap-1 sm:gap-2" : "gap-2")}>
            {user && !profile && (
              <Link href="/welcome" className={buttonVariants({ className: "rounded-full" })}>
                {tAuth("completeSignUp")}
              </Link>
            )}
            {actsAsCompany && (
              // El atajo de las empresas, siempre a la vista (como "Hazte anfitrión" en Airbnb).
              // Entre 1024 y 1279 px las pestañas ocupan el centro: ahí (y en el celular) queda solo el "+".
              <Tip label={t("newJob")}>
                <Link href="/dashboard/jobs/new" className={cn(buttonVariants(), "shrink-0 gap-1.5 px-3 sm:px-4 lg:px-3 xl:px-4")}>
                  <Plus aria-hidden="true" className="size-4" />
                  <span className="sr-only sm:not-sr-only lg:sr-only xl:not-sr-only">{t("newJob")}</span>
                </Link>
              </Tip>
            )}
            {/* Sin sesión queda a la izquierda del idioma. Con la calculadora el encabezado se aprieta un poco en el celular. */}
            {showCalendar && <CalendarButton />}
            {showCalculator && <SalaryCalculator />}
            {profile && <MessagesLink initialCount={unreadMessages} />}
            {profile && <NotificationBell initialCount={unreadNotifications} />}
            {user ? (
              <UserMenu
                name={person?.full_name ?? ""}
                email={user.email ?? ""}
                photo={avatarUrl(person?.avatar_path)}
                entries={entries}
              />
            ) : (
              <>
                <LocaleSwitcher compact={showCalculator} />
                <Link href="/sign-in" className={buttonVariants({ variant: "ghost", className: cn("rounded-full", showCalculator && "max-sm:px-3") })}>
                  {tAuth("signIn")}
                </Link>
                <Link href="/sign-up" className={cn(buttonVariants(), "hidden sm:inline-flex")}>
                  {tAuth("createAccount")}
                </Link>
              </>
            )}
            {DARK_MODE_ENABLED && <ThemeToggle />}
          </div>
        </div>
        {/* Sin Suspense a propósito: el buscador tiene que llegar en el HTML inicial (funciona sin JavaScript). */}
        <SearchBar countries={countryOptions(locale)} />
        <SectionTabs className="-mx-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:hidden" />
      </div>
      <CommandPalette links={paletteLinks} />
    </header>
  );
}
