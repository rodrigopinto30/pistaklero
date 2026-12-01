// Da rol de admin a una cuenta nueva (ingresó una vez, sin elegir rol). Sirve para el primer admin;
// los siguientes se nombran desde el panel (/admin → Admins).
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

let user;
for (let page = 1; !user; page++) {
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
  if (error) throw error;
  user = data.users.find((u) => u.email?.toLowerCase() === email);
  if (data.users.length < 200) break;
}
if (!user) {
  console.error(`No existe una cuenta con ${email}. Ingresá primero con ese email.`);
  process.exit(1);
}

const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle();
if (profile?.role === "admin") {
  console.log(`${email} ya era admin.`);
  process.exit(0);
}
if (profile) {
  console.error(`La cuenta ya tiene rol "${profile.role}". Por seguridad, usá una cuenta nueva para administrar.`);
  process.exit(1);
}
const { error } = await admin.from("profiles").insert({ id: user.id, role: "admin" });
if (error) throw error;
await admin.from("audit_log").insert({ actor_id: null, action: "admin.granted", target_type: "user", target_id: user.id, metadata: { email } });
console.log(`✔ ${email} ahora es admin.`);
