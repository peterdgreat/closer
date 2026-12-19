import { unsignedReadDenied } from "./r2-denial.mjs";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";

const { R2_ACCOUNT_ID, R2_ENDPOINT, R2_BUCKET_NAME: Bucket,
  R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
if (!accessKeyId || !secretAccessKey || !Bucket || !/^[0-9a-f]{32}$/.test(R2_ACCOUNT_ID ?? "") ||
    R2_ENDPOINT !== "https://" + R2_ACCOUNT_ID + ".r2.cloudflarestorage.com") {
  throw new Error("Missing credentials or unexpected R2 endpoint");
}
const client = new S3Client({ region: "auto", endpoint: R2_ENDPOINT, forcePathStyle: true,
  requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
  credentials: { accessKeyId, secretAccessKey } });
const Key = "checks/" + randomUUID() + ".txt";
const payload = randomUUID();
const sign = command => getSignedUrl(client, command, { expiresIn: 90 });
const request = (url, init) => fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(15000) });
let uploaded = false;
try {
  const write = await sign(new PutObjectCommand({ Bucket, Key, ContentType: "text/plain" }));
  const result = await request(write, { method: "PUT", body: payload, headers: { "Content-Type": "text/plain" } });
  if (!result.ok) throw new Error();
  uploaded = true;
  const read = await sign(new GetObjectCommand({ Bucket, Key }));
  const response = await request(read);
  if (!response.ok || await response.text() !== payload) throw new Error();
  const unsigned = new URL(read);
  unsigned.search = "";
  if (!(await unsignedReadDenied(await request(unsigned)))) throw new Error();
} catch {
  console.error("R2 verification failed. Check the bucket, permissions and credentials.");
  process.exitCode = 1;
} finally {
  if (uploaded) {
    try {
      await client.send(new DeleteObjectCommand({ Bucket, Key }), { abortSignal: AbortSignal.timeout(15000) });
    } catch {
      console.error("Could not remove the synthetic check object.", Key);
      process.exitCode = 1;
    }
  }
  client.destroy();
}
if (!process.exitCode) console.log("Signed upload and download passed. Unsigned access denied. Synthetic object deleted.");
