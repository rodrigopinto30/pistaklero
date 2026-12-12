// Los archivos de los buckets, para la copia diaria (scripts/backup.sh) y para restaurarla
// (scripts/backup-restore.sh).
//
//   node scripts/backup-storage.mjs bajar <carpeta>   lista storage.objects y baja cada archivo a <carpeta>/storage
//                                                      (BACKUP_DB_URL y BACKUP_SUPABASE_URL; para los buckets
//                                                      privados, también BACKUP_S3_ACCESS_KEY_ID,
//                                                      BACKUP_S3_SECRET_ACCESS_KEY, BACKUP_S3_REGION y
//                                                      BACKUP_S3_ENDPOINT)
//   node scripts/backup-storage.mjs subir <carpeta>   sube <carpeta>/storage al proyecto nuevo
//                                                      (RESTORE_SUPABASE_URL y RESTORE_SECRET_KEY)
//
// No imprime nombres de archivos ni datos: los logs de GitHub Actions son públicos.
import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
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

// Un nombre de la base nunca escribe fuera de la carpeta de su bucket (p. ej. con "..").
function localPath(bucket, name) {
  const file = path.resolve(root, bucket, name);
  if (!file.startsWith(path.join(root, bucket) + path.sep) || bucket.includes("/") || bucket.startsWith(".")) {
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

function withoutS3Key() {
  const rest = { ...process.env };
  delete rest.BACKUP_S3_ACCESS_KEY_ID;
  delete rest.BACKUP_S3_SECRET_ACCESS_KEY;
  return rest;
}

function query(sql) {
  const output = execFileSync(
    "pnpm",
    ["exec", "supabase", "db", "query", `--remote=${env("BACKUP_DB_URL")}`, "--read-only", "--output-format", "json", sql],
    // La CLI no necesita la clave S3: no la hereda.
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 256 * 1024 * 1024, env: withoutS3Key() },
  );
  return JSON.parse(output);
}

// Los buckets privados (los CVs) se bajan por el protocolo S3 de Supabase Storage, con una clave S3
// (Storage → S3 Connection). Ojo: esa clave lee y escribe todo Storage sin RLS (Supabase no tiene claves
// de solo lectura); acá solo se usa para GET. Cada pedido va firmado con AWS SigV4.
function s3Client(base) {
  const keyId = env("BACKUP_S3_ACCESS_KEY_ID");
  const secret = env("BACKUP_S3_SECRET_ACCESS_KEY");
  const region = env("BACKUP_S3_REGION");
  // El que muestra Supabase en Storage → S3 (en producción, <ref>.storage.supabase.co); en local, el de la API.
  const endpoint = new URL((process.env.BACKUP_S3_ENDPOINT || `${base}/storage/v1/s3`).replace(/\/$/, ""));
  const hmac = (key, text) => createHmac("sha256", key).update(text).digest();
  // SigV4 pide codificar todo salvo letras, números y - _ . ~ (encodeURIComponent deja pasar !'()*).
  const encode = (part) => encodeURIComponent(part).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return (bucket, name) => {
    const pathname = `${endpoint.pathname}/${encode(bucket)}/${name.split("/").map(encode).join("/")}`;
    const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
    const day = stamp.slice(0, 8);
    const scope = `${day}/${region}/s3/aws4_request`;
    const signed = "host;x-amz-content-sha256;x-amz-date";
    const canonical = ["GET", pathname, "", `host:${endpoint.host}`, "x-amz-content-sha256:UNSIGNED-PAYLOAD", `x-amz-date:${stamp}`, "", signed, "UNSIGNED-PAYLOAD"].join("\n");
    const toSign = ["AWS4-HMAC-SHA256", stamp, scope, createHash("sha256").update(canonical).digest("hex")].join("\n");
    const key = hmac(hmac(hmac(hmac(`AWS4${secret}`, day), region), "s3"), "aws4_request");
    return {
      url: `${endpoint.origin}${pathname}`,
      headers: {
        "x-amz-content-sha256": "UNSIGNED-PAYLOAD",
        "x-amz-date": stamp,
        authorization: `AWS4-HMAC-SHA256 Credential=${keyId}/${scope}, SignedHeaders=${signed}, Signature=${hmac(key, toSign).toString("hex")}`,
      },
    };
  };
}

async function download() {
  const base = env("BACKUP_SUPABASE_URL").replace(/\/$/, "");
  const buckets = query("select id, public from storage.buckets order by id");
  const closed = new Set(buckets.filter((bucket) => !bucket.public).map((bucket) => bucket.id));
  const signed = closed.size ? s3Client(base) : null;

  const objects = query(
    "select bucket_id as bucket, name, coalesce(metadata->>'mimetype', 'application/octet-stream') as content_type from storage.objects order by 1, 2",
  );
  const missing = [];
  await pool(objects, 8, async (object) => {
    const file = localPath(object.bucket, object.name);
    await withRetries(async () => {
      // La firma lleva la hora: se arma de nuevo en cada intento.
      const viaS3 = closed.has(object.bucket);
      const { url, headers } = viaS3
        ? signed(object.bucket, object.name)
        : { url: `${base}/storage/v1/object/public/${encodeURIComponent(object.bucket)}/${object.name.split("/").map(encodeURIComponent).join("/")}`, headers: {} };
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
      // Por S3, solo NoSuchKey es "falta el archivo": una clave o un endpoint mal configurados frenan la
      // copia en vez de dejar los CVs afuera sin avisar.
      const gone = viaS3
        ? response.status === 404 && (await response.clone().text()).includes("NoSuchKey")
        : response.status === 404 || response.status === 400;
      if (gone) {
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
  // Sin cantidades: el log es público (los números quedan en manifest.json, que va cifrado).
  console.log(`Archivos: bajados${missing.length ? "; algunos no están en el storage (ver manifest.json)" : ""}.`);
  if (missing.some((object) => closed.has(object.bucket))) {
    console.log("::warning::Faltan archivos de un bucket privado (CVs): la base los nombra pero el storage no los tiene.");
  }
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
  await pool(files, 4, async (object) => {
    const body = await readFile(localPath(object.bucket, object.name));
    await withRetries(async () => {
      const { error } = await supabase.storage.from(object.bucket).upload(object.name, body, { contentType: object.content_type, upsert: true });
      if (error) throw error;
    });
  });
  console.log("Archivos: subidos.");
}

try {
  await (command === "bajar" ? download() : upload());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
