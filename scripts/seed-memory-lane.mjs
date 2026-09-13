import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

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
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnv(".env.dev");
loadEnv(".env.development.local");

const required = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "R2_ENDPOINT",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
];
for (const name of required) {
  if (!process.env[name]) throw new Error(`Missing ${name}. Add it to .env.dev before seeding.`);
}

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const r2 = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
  forcePathStyle: true,
});

function svgPhoto(index, title, color) {
  const safeTitle = title.replace(/[<&>]/g, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900"><rect width="1200" height="900" fill="${color}"/><circle cx="940" cy="190" r="150" fill="#fff" opacity=".3"/><circle cx="210" cy="760" r="230" fill="#fff" opacity=".2"/><rect x="90" y="100" width="1020" height="700" rx="42" fill="#fff" opacity=".18"/><text x="120" y="650" fill="#fff" font-family="sans-serif" font-size="72" font-weight="700">${safeTitle}</text><text x="120" y="730" fill="#fff" opacity=".8" font-family="sans-serif" font-size="34">Seed memory ${index + 1}</text></svg>`;
}

const colors = ["#245540", "#6f8f78", "#c46b45", "#7589a6", "#b08b5e", "#8b6b83"];
const captions = [
  "A quiet little morning.",
  "Those tiny hands.",
  "A sleepy smile.",
  "Getting to know the world.",
  "A good day to remember.",
  "Look how much they've grown.",
];

const { data: family, error: familyError } = await supabase
  .from("families")
  .select("id, children(id, name, date_of_birth)")
  .order("created_at", { ascending: true })
  .limit(1)
  .maybeSingle();
if (familyError) throw familyError;
if (!family?.id || !family.children?.[0]) {
  throw new Error("No family and child found. Complete onboarding before running the seed.");
}

const { data: parent, error: parentError } = await supabase
  .from("family_members")
  .select("user_id")
  .eq("family_id", family.id)
  .eq("role", "parent")
  .limit(1)
  .maybeSingle();
if (parentError) throw parentError;
if (!parent?.user_id) throw new Error("No parent found for the first family.");

const child = family.children[0];
const { data: existing, error: existingError } = await supabase
  .from("moments")
  .select("id")
  .eq("family_id", family.id)
  .eq("child_id", child.id)
  .like("caption", "[Seed] %");
if (existingError) throw existingError;

const existingIds = (existing ?? []).map((row) => row.id);
if (existingIds.length) {
  const { error } = await supabase.from("moments").delete().in("id", existingIds);
  if (error) throw error;
}

const birth = new Date(`${child.date_of_birth}T12:00:00Z`);
const today = new Date();
const ageDays = Math.max(0, Math.floor((today.getTime() - birth.getTime()) / 86400000));
const offsets = [...new Set([0, 1, 3, 6, 8, 10, 14, 16, 18, 21, 24, 28, 35, 42, 49, 56, 70, 84, 98, 112, 126, 140, 154, 168].filter((offset) => offset <= ageDays))];
if (offsets.length < 4) throw new Error("The child is too young for a useful multi-period seed. Add a few memories manually first.");

const moments = offsets.map((offset, index) => {
  const occurred = new Date(birth.getTime() + offset * 86400000);
  occurred.setUTCHours(12, 0, 0, 0);
  return {
    family_id: family.id,
    child_id: child.id,
    creator_id: parent.user_id,
    caption: `[Seed] ${captions[index % captions.length]}`,
    occurred_at: occurred.toISOString(),
  };
});

const { data: inserted, error: insertError } = await supabase.from("moments").insert(moments).select("id, occurred_at");
if (insertError) throw insertError;

const mediaRows = [];
for (const [index, moment] of inserted.entries()) {
  const objectKey = `families/${family.id}/moments/seed-memory-${String(index + 1).padStart(2, "0")}.svg`;
  const svg = svgPhoto(index, child.name, colors[index % colors.length]);
  await r2.send(new PutObjectCommand({
    Bucket: process.env.R2_BUCKET_NAME,
    Key: objectKey,
    Body: Buffer.from(svg),
    ContentType: "image/svg+xml",
  }));
  mediaRows.push({
    moment_id: moment.id,
    family_id: family.id,
    object_key: objectKey,
    kind: "image",
    mime_type: "image/svg+xml",
    byte_size: Buffer.byteLength(svg),
    sort_order: 0,
  });
}

const { error: mediaError } = await supabase.from("media").insert(mediaRows);
if (mediaError) throw mediaError;

console.log(`Seeded ${inserted.length} memories for ${child.name} in family ${family.id}.`);
console.log("Seed captions start with [Seed] and are safe to remove by rerunning this command.");
