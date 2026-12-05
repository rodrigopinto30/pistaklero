// Los archivos de los buckets, para la copia diaria (scripts/backup.sh) y para restaurarla
// (scripts/backup-restore.sh).
//
//   node scripts/backup-storage.mjs bajar <carpeta>   lista storage.objects y baja cada archivo a <carpeta>/storage
//                                                      (BACKUP_DB_URL y BACKUP_SUPABASE_URL)
//   node scripts/backup-storage.mjs subir <carpeta>   sube <carpeta>/storage al proyecto nuevo
//                                                      (RESTORE_SUPABASE_URL y RESTORE_SECRET_KEY)
//
// No imprime nombres de archivos ni datos: los logs de GitHub Actions son públicos.
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const [command, dir] = process.argv.slice(2);
if (!["bajar", "subir"].includes(command) || !dir) {
  console.error("Uso: node scripts/backup-storage.mjs bajar|subir <carpeta>");
  process.exit(1);
}
const root = path.resolve(dir, "storage");

function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name}.`);
  return value;
}

// Un nombre de la base nunca escribe fuera de <carpeta>/storage (p. ej. con "..").
function localPath(bucket, name) {
  const file = path.resolve(root, bucket, name);
  if (!file.startsWith(root + path.sep) || bucket.includes("/") || bucket.startsWith(".")) {
    throw new Error("Hay un archivo con un nombre inválido en storage.objects.");
  }
  return file;
}

async function pool(items, size, work) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) await work(items[next++]);
  }));
}

async function withRetries(work) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (attempt === 3 || error.final) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    }
  }
}

function query(sql) {
  const output = execFileSync(
    "pnpm",
    ["exec", "supabase", "db", "query", `--remote=${env("BACKUP_DB_URL")}`, "--read-only", "--output-format", "json", sql],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 256 * 1024 * 1024 },
  );
  return JSON.parse(output);
}

async function download() {
  const base = env("BACKUP_SUPABASE_URL").replace(/\/$/, "");
  const buckets = query("select id, public from storage.buckets order by id");
  // Los privados necesitarían la clave secreta en GitHub: mejor fallar y decidirlo cuando aparezca uno.
  const closed = buckets.filter((bucket) => !bucket.public);
  if (closed.length) throw new Error(`Hay ${closed.length} bucket(s) privados: la copia solo sabe bajar archivos públicos.`);

  const objects = query(
    "select bucket_id as bucket, name, coalesce(metadata->>'mimetype', 'application/octet-stream') as content_type from storage.objects order by 1, 2",
  );
  const missing = [];
  await pool(objects, 8, async (object) => {
    const file = localPath(object.bucket, object.name);
    const url = `${base}/storage/v1/object/public/${encodeURIComponent(object.bucket)}/${object.name.split("/").map(encodeURIComponent).join("/")}`;
    await withRetries(async () => {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (response.status === 404 || response.status === 400) {
        missing.push(object);
        return;
      }
      if (!response.ok) throw Object.assign(new Error(`El storage respondió ${response.status}.`), { final: response.status < 500 && response.status !== 429 });
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, Buffer.from(await response.arrayBuffer()));
    });
  });

  const [migration] = query("select max(version) as version from supabase_migrations.schema_migrations");
  const manifest = {
    createdAt: new Date().toISOString(),
    commit: process.env.GITHUB_SHA ?? gitCommit(),
    lastMigration: migration?.version ?? null,
    versions: await serviceVersions(base),
    buckets: buckets.map((bucket) => bucket.id),
    files: objects.filter((object) => !missing.includes(object)),
    // Filas de storage.objects sin archivo (p. ej. borrado a medias): se anotan, no frenan la copia.
    missing,
  };
  await writeFile(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(`Archivos: ${manifest.files.length} bajados${missing.length ? `, ${missing.length} sin archivo en el storage` : ""}.`);
}

// Las versiones de Auth y Storage de producción: la prueba de restauración (scripts/backup-verify.sh)
// levanta las mismas, porque sus tablas cambian entre versiones. Auth pide la clave publishable (es pública).
async function serviceVersions(base) {
  const tag = (value) => (typeof value === "string" && /^v?\d+\.\d+\.\d+$/.test(value.trim()) ? `v${value.trim().replace(/^v/, "")}` : null);
  const read = async (url, init, pick) => {
    try {
      const response = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
      return response.ok ? tag(await pick(response)) : null;
    } catch {
      return null;
    }
  };
  const key = process.env.BACKUP_SUPABASE_PUBLISHABLE_KEY;
  return {
    storage: await read(`${base}/storage/v1/version`, {}, (response) => response.text()),
    auth: key ? await read(`${base}/auth/v1/health`, { headers: { apikey: key } }, async (response) => (await response.json()).version) : null,
  };
}

function gitCommit() {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

async function upload() {
  const { createClient } = await import("@supabase/supabase-js");
  const supabase = createClient(env("RESTORE_SUPABASE_URL"), env("RESTORE_SECRET_KEY"), { auth: { persistSession: false } });
  const { files } = JSON.parse(await readFile(path.join(dir, "manifest.json"), "utf8"));
  let done = 0;
  await pool(files, 4, async (object) => {
    const body = await readFile(localPath(object.bucket, object.name));
    await withRetries(async () => {
      const { error } = await supabase.storage.from(object.bucket).upload(object.name, body, { contentType: object.content_type, upsert: true });
      if (error) throw error;
    });
    done++;
  });
  console.log(`Archivos: ${done} subidos.`);
}

try {
  await (command === "bajar" ? download() : upload());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
