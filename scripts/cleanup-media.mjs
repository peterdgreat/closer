import { createClient } from "@supabase/supabase-js";
import { S3Client, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { cleanupBatch } from "./cleanup-batch.mjs";

const env = name => {
  const value = process.env[name];
  if (!value) throw new Error("Missing " + name);
  return value;
};
const db = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"),
  { auth: { persistSession: false, autoRefreshToken: false } });
const storage = new S3Client({
  endpoint: env("R2_ENDPOINT"), region: "auto", forcePathStyle: true,
  credentials: { accessKeyId: env("R2_ACCESS_KEY_ID"), secretAccessKey: env("R2_SECRET_ACCESS_KEY") },
});
const Bucket = env("R2_BUCKET_NAME");
try {
  const result = await cleanupBatch(db, Key => storage.send(new DeleteObjectCommand({ Bucket, Key }),
    { abortSignal: AbortSignal.timeout(15000) }));
  console.log(JSON.stringify(result));
  if (result.failed) process.exitCode = 1;
} catch {
  console.error("Cleanup unavailable");
  process.exitCode = 1;
} finally {
  storage.destroy();
}
