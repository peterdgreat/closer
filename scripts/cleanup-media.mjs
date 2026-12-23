import { createClient } from "@supabase/supabase-js";
import { S3Client, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { monitorCleanup } from "./cleanup-monitor.mjs";

const env = name => {
  const value = process.env[name];
  if (!value) throw new Error("Missing " + name);
  return value;
};

let storage;
try {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== "--monitor-only")) throw new Error("Invalid arguments");
  const db = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch(input, init) {
        const timeout = AbortSignal.timeout(15_000);
        return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
      },
    },
  });
  let remove;
  if (!args.length) {
    storage = new S3Client({
      endpoint: env("R2_ENDPOINT"), region: "auto", forcePathStyle: true,
      credentials: { accessKeyId: env("R2_ACCESS_KEY_ID"), secretAccessKey: env("R2_SECRET_ACCESS_KEY") },
    });
    const Bucket = env("R2_BUCKET_NAME");
    remove = Key => storage.send(new DeleteObjectCommand({ Bucket, Key }),
      { abortSignal: AbortSignal.timeout(15_000) });
  }
  const result = await monitorCleanup(db, remove);
  console.log(JSON.stringify(result));
  if (result.alert) process.exitCode = 1;
} catch {
  console.error(JSON.stringify({ operation: "media_cleanup", alert: true, unavailable: true }));
  process.exitCode = 1;
} finally {
  storage?.destroy();
}
