import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createClient } from "@supabase/supabase-js";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, promises as fs } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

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
  ?? join(homedir(), ".closer-video-poster-backfill.json");

const required = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"];
for (const name of required) if (!process.env[name]) throw new Error(`Missing ${name}.`);

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const r2 = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY },
  forcePathStyle: true,
});

function posterKey(objectKey) {
  const dot = objectKey.lastIndexOf(".");
  return `${objectKey.slice(0, dot)}-poster.jpg`;
}

async function readState() {
  try {
    return new Set(JSON.parse(await fs.readFile(statePath, "utf8")));
  } catch {
    return new Set();
  }
}

async function writeState(state) {
  await fs.mkdir(resolve(statePath, ".."), { recursive: true });
  await fs.writeFile(statePath, JSON.stringify([...state].sort(), null, 2));
}

async function hasObject(key) {
  try {
    await r2.send(new HeadObjectCommand({ Bucket: process.env.R2_BUCKET_NAME, Key: key }));
    return true;
  } catch {
    return false;
  }
}

async function generatePoster(objectKey) {
  const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const input = join(tmpdir(), `closer-video-${id}-${basename(objectKey)}`);
  const output = `${input}.jpg`;
  try {
    const object = await r2.send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET_NAME, Key: objectKey }));
    if (!object.Body) throw new Error("R2 object has no body");
    await fs.writeFile(input, Buffer.from(await object.Body.transformToByteArray()));
    await execFileAsync("ffmpeg", ["-y", "-ss", "1", "-i", input, "-frames:v", "1", "-vf", "scale=640:-2:force_original_aspect_ratio=decrease", "-q:v", "4", output], { windowsHide: true });
    const body = await fs.readFile(output);
    await r2.send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET_NAME, Key: posterKey(objectKey), Body: body, ContentType: "image/jpeg" }));
  } finally {
    await fs.rm(input, { force: true });
    await fs.rm(output, { force: true });
  }
}

const state = await readState();
const { data: videos, error } = await supabase
  .from("media")
  .select("object_key")
  .eq("kind", "video")
  .order("object_key")
  .limit(5000);
if (error) throw error;

const candidates = (videos ?? []).filter(({ object_key }) => !state.has(object_key));
console.log(`${apply ? "Apply" : "Dry run"}: ${Math.min(limit, candidates.length)} of ${candidates.length} unprocessed video(s).`);
if (!apply) {
  console.log("Re-run with --apply --limit=N to generate posters. Originals are never deleted.");
  process.exit(0);
}

for (const { object_key: objectKey } of candidates.slice(0, limit)) {
  const key = posterKey(objectKey);
  if (await hasObject(key)) {
    state.add(objectKey);
    continue;
  }
  try {
    await generatePoster(objectKey);
    state.add(objectKey);
    console.log(`Generated ${key}`);
    await writeState(state);
  } catch (generationError) {
    console.error(`Failed ${objectKey}: ${generationError instanceof Error ? generationError.message : generationError}`);
  }
}

await writeState(state);