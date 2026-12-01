// Vuelve admin a una cuenta recién registrada: puede haber completado el registro como candidata o
// como empresa (eso se descarta y queda como admin, con su nombre y su foto). Si la cuenta ya tiene
// actividad (postulaciones, publicaciones, mensajes, ofertas o equipo), se rechaza: usá otra.
// Sirve para el primer admin; los siguientes se nombran desde el panel (/admin → Admins).
//
//   ./run.sh pnpm admin:grant persona@ejemplo.com                              # local (.env.local)
//   ./run.sh pnpm admin:grant persona@ejemplo.com --env .env.production.local  # producción
//
// Usa la clave secreta de Supabase del archivo de entorno: solo para quien administra el sistema.
// El archivo de producción no se versiona (.env* está en .gitignore).
// La opción es --env y no --env-file: esa la intercepta Node aunque vaya después del script.
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const envFlag = args.indexOf("--env");
const envFile = envFlag >= 0 ? args[envFlag + 1] : ".env.local";
const email = args.find((arg, i) => !arg.startsWith("--") && (envFlag < 0 || i !== envFlag + 1))?.trim().toLowerCase();
if (!email || !envFile) {
  console.error("Uso: pnpm admin:grant <email> [--env .env.production.local]");
  process.exit(1);
}
if (!existsSync(envFile)) {
  console.error(`No existe ${envFile}. Para producción, primero hay que crear el proyecto de Supabase en la nube y ese archivo con sus claves.`);
  process.exit(1);
}

const env = Object.fromEntries(
  readFileSync(envFile, "utf8")
    .split("\n")
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).replace(/^"(.*)"$/, "$1")])
);
if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
  console.error(`Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SECRET_KEY en ${envFile}.`);
  process.exit(1);
}
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

// Todo lo hace la base (make_admin): busca la cuenta, revisa que no tenga actividad y la convierte.
const ACTIVITY = { applications: "postulaciones", posts: "publicaciones", messages: "mensajes", jobs: "ofertas", team: "equipo en una empresa" };
const { error } = await admin.rpc("make_admin", { p_email: email });
if (error?.message === "already_admin") {
  console.log(`${email} ya era admin.`);
  process.exit(0);
}
if (error?.message === "user_not_found") {
  console.error(`No existe una cuenta con ${email}. Registrate primero con ese email.`);
  process.exit(1);
}
if (error?.message === "has_activity") {
  const what = (error.details ?? "").split(",").map((key) => ACTIVITY[key] ?? key).join(", ");
  console.error(`${email} ya tiene actividad (${what}): no se puede volver admin. Usá una cuenta recién registrada.`);
  process.exit(1);
}
if (error) throw error;
console.log(`✔ ${email} ahora es admin.`);
