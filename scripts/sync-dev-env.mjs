import { copyFileSync, existsSync } from "fs";
import { resolve } from "path";

const source = resolve(process.cwd(), ".env.dev");
const dest = resolve(process.cwd(), ".env.development.local");

if (!existsSync(source)) {
  console.warn("No .env.dev found. Copy .env.example to .env.dev and add your Supabase keys.");
  process.exit(0);
}

copyFileSync(source, dest);
