#!/usr/bin/env node
import {
  PutBucketCorsCommand,
  GetBucketCorsCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

function loadEnv(filename) {
  const filepath = resolve(process.cwd(), filename);
  if (!existsSync(filepath)) return {};
  const result = {};
  const contents = readFileSync(filepath, "utf8");
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      result[key] = value;
    }
  }
  return result;
}

Object.assign(process.env, loadEnv(".env.dev"));
Object.assign(process.env, loadEnv(".env.development.local"));
Object.assign(process.env, loadEnv(".env.production.local"));

const required = [
  "R2_ENDPOINT",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
];
for (const name of required) {
  if (!process.env[name]) {
    console.error(`Missing ${name}. Set it in .env.dev or .env.production.local.`);
    process.exit(1);
  }
}

const client = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
  forcePathStyle: true,
});

const Bucket = process.env.R2_BUCKET_NAME;
const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const origin = appUrl.replace(/\/$/, "");

const corsConfig = {
  CORSConfiguration: {
    CORSRules: [
      {
        AllowedOrigins: [origin],
        AllowedMethods: ["GET", "PUT", "HEAD"],
        AllowedHeaders: [
          "Content-Type",
          "Accept",
          "Origin",
          "Cache-Control",
        ],
        ExposeHeaders: ["ETag"],
        MaxAgeSeconds: 86400,
      },
      {
        AllowedOrigins: ["*"],
        AllowedMethods: ["GET", "HEAD"],
        AllowedHeaders: ["Range"],
        ExposeHeaders: ["ETag", "Content-Length", "Content-Range"],
        MaxAgeSeconds: 86400,
      },
    ],
  },
};

async function main() {
  console.log(`Applying CORS to R2 bucket: ${Bucket}`);
  console.log(`Allowed upload origin: ${origin}`);

  try {
    await client.send(new PutBucketCorsCommand({ Bucket, ...corsConfig }));
    console.log("CORS policy applied successfully.");
  } catch (err) {
    console.error("Failed to apply CORS policy:");
    console.error(err.message || String(err));
    if (err.$metadata) console.error("Metadata:", err.$metadata);
    process.exit(1);
  }

  try {
    const result = await client.send(new GetBucketCorsCommand({ Bucket }));
    console.log("\nVerified CORS rules currently on the bucket:");
    for (const [idx, rule] of (result.CORSRules || []).entries()) {
      console.log(`\nRule ${idx + 1}:`);
      console.log(`  Origins:   ${rule.AllowedOrigins?.join(", ") ?? "(none)"}`);
      console.log(`  Methods:   ${rule.AllowedMethods?.join(", ") ?? "(none)"}`);
      console.log(`  Headers:   ${rule.AllowedHeaders?.join(", ") ?? "(none)"}`);
      console.log(`  Expose:    ${rule.ExposeHeaders?.join(", ") ?? "(none)"}`);
      console.log(`  Max-Age:   ${rule.MaxAgeSeconds ?? 0}s`);
    }
  } catch (err) {
    console.error("\nCould not read back CORS config for verification:");
    console.error(err.message || String(err));
  }
}

await main();
