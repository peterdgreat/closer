import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { existsSync, readFileSync, promises as fs } from "node:fs";
import { homedir } from "node:os";
import { resolve, join } from "node:path";

function loadEnv(filename) {
  const filepath = resolve(process.cwd(), filename);
  if (!existsSync(filepath)) return;
  for (const rawLine of readFileSync(filepath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnv(".env.dev");
loadEnv(".env.development.local");

const args = new Set(process.argv.slice(2));
const limitArg = process.argv.find((arg) => arg.startsWith("--limit="));
const limit = Math.min(50, Math.max(1, Number(limitArg?.split("=")[1] ?? 10)));
const apply = args.has("--apply");
const statePath = process.argv.find((arg) => arg.startsWith("--state="))?.split("=")[1]
  ?? join(homedir(), ".closer-image-thumbnail-backfill.json");
const required = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"];
for (const name of required) if (!process.env[name]) throw new Error(`Missing ${name}.`);

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
const r2 = new S3Client({ region: "auto", endpoint: process.env.R2_ENDPOINT, credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY }, forcePathStyle: true });

function thumbnailKey(key) {
  const dot = key.lastIndexOf(".");
  return `${key.slice(0, dot)}-thumbnail.jpg`;
}
async function readState() {
  try { return new Set(JSON.parse(await fs.readFile(statePath, "utf8"))); } catch { return new Set(); }
}
async function writeState(state) {
  await fs.writeFile(statePath, JSON.stringify([...state].sort(), null, 2));
}
async function exists(key) {
  try { await r2.send(new HeadObjectCommand({ Bucket: process.env.R2_BUCKET_NAME, Key: key })); return true; } catch { return false; }
}
async function generate(key) {
  const object = await r2.send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET_NAME, Key: key }));
  if (!object.Body) throw new Error("R2 object has no body");
  const input = Buffer.from(await object.Body.transformToByteArray());
  const output = await sharp(input, { failOn: "none" }).resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 78, mozjpeg: true }).toBuffer();
  await r2.send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET_NAME, Key: thumbnailKey(key), Body: output, ContentType: "image/jpeg" }));
  return { bytes: output.byteLength, width: 640 };
}

const state = await readState();
const { data: rows, error } = await supabase.from("media").select("object_key").eq("kind", "image").order("object_key").limit(5000);
if (error) throw error;
const candidates = (rows ?? []).filter(({ object_key }) => !state.has(object_key));
console.log(`${apply ? "Apply" : "Dry run"}: ${Math.min(limit, candidates.length)} of ${candidates.length} unprocessed image(s).`);
if (!apply) {
  console.log("Re-run with --apply --limit=N to generate thumbnails. Originals are never deleted.");
  process.exit(0);
}
for (const { object_key: key } of candidates.slice(0, limit)) {
  if (await exists(thumbnailKey(key))) { state.add(key); continue; }
  try {
    const result = await generate(key);
    state.add(key);
    await writeState(state);
    console.log(`Generated ${thumbnailKey(key)} (${result.bytes} bytes)`);
  } catch (generationError) {
    console.error(`Failed ${key}: ${generationError instanceof Error ? generationError.message : generationError}`);
  }
}
await writeState(state);
