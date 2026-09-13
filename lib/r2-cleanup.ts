import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { bucket, r2Client } from "@/lib/r2";

export async function deleteR2Objects(
  objectKeys: string[],
  opts?: { client?: S3Client },
): Promise<{ deleted: string[]; errors: { key: string; message: string }[] }> {
  if (!objectKeys.length) return { deleted: [], errors: [] };
  const client = opts?.client ?? r2Client();
  const Bucket = bucket();
  const deleted: string[] = [];
  const errors: { key: string; message: string }[] = [];

  await Promise.all(
    objectKeys.map(async (key) => {
      try {
        await client.send(
          new DeleteObjectCommand({ Bucket, Key: key }),
        );
        deleted.push(key);
      } catch (err) {
        errors.push({
          key,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }),
  );

  return { deleted, errors };
}
