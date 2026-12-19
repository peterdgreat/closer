# Closer

Private family moments for parents and distant relatives. V0.1 tests one hypothesis: parents will share everyday baby moments in one private place, and family members will actually use it to stay connected.

This is not a social network. There are no public profiles, followers, or public media URLs.

## Stack

- Next.js 15 (App Router) + TypeScript
- Supabase Auth + PostgreSQL + Row Level Security
- Cloudflare R2 for private media (signed uploads and signed views)

## Local setup

1. Create a [Supabase](https://supabase.com) project.
2. Create a Cloudflare R2 bucket. Keep the bucket **private**. Create an API token with object read/write for that bucket.
3. Copy `.env.example` to `.env.dev` (local) and `.env.production` (builds). Fill in values from Supabase **Settings → API**:
   - `NEXT_PUBLIC_SUPABASE_URL` is the **Project URL** (`https://<project-ref>.supabase.co`), not the dashboard page URL.
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` is the **anon / public** key.
   
   `npm run dev` copies `.env.dev` to `.env.development.local` (gitignored) so Next.js loads it. `npm run build` uses `.env.production`.
4. On an empty project apply every SQL migration in filename order. For existing projects compare the actual ledger and SQL contents first. See [database verification](tests/db/README.md) for the development version mapping and [operations](OPERATIONS.md) for rollout checks.

5. In the Supabase dashboard:

   - Authentication → Providers: enable **Email** (magic link) and **Google**.
   - Authentication → URL configuration:
     - Site URL: `http://localhost:3000`
     - Redirect URLs: `http://localhost:3000/auth/callback`
   - For Google, add the authorized redirect URI from Supabase to your Google Cloud OAuth client.

6. Install and run:

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment variables

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Public origin, used for invite links |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase **Project URL** (`https://<ref>.supabase.co`). Not `https://supabase.com/dashboard/...` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser-safe anon key (RLS still applies) |
| `R2_ACCOUNT_ID` | Cloudflare account id (documentation; endpoint is required) |
| `R2_ACCESS_KEY_ID` | R2 access key |
| `R2_SECRET_ACCESS_KEY` | R2 secret |
| `R2_BUCKET_NAME` | Private bucket name |
| `R2_ENDPOINT` | `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` |

The Next.js server never proxies photo/video bytes. It only mints short-lived signed URLs after checking family membership.

## Core flow

Parent: sign up → create child (creates a private family) → invite relatives → upload a moment → family opens the timeline → react and comment.

Relatives join from a simple invite page. Links expire after 7 days and can only be used once.

## Scripts

```bash
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
npm run seed:memory-lane
```

`npm run seed:memory-lane` is a development-only helper. It uses the first family and child in Supabase, removes prior `[Seed]` memories, creates historical moments across the child's available age, and uploads generated SVG test photos to the private R2 bucket. Add `SUPABASE_SERVICE_ROLE_KEY` to `.env.dev` before running it. Never expose that key in browser code or commit it.

Closer is installable as a PWA. The service worker caches only static shell resources, icons, and the manifest; it does not cache authenticated API responses, Supabase sessions, signed R2 URLs, photos, or videos. Production brand assets live under `public/icons` and `public/brand`.

## Memory Inbox (V0.2)

Parents can choose **Choose from Library** from Add Memory to select several supported photos/videos, review suggested dates and groups, and add them to Memory Lane while bounded uploads continue during in-app navigation. Existing single-memory creation is unchanged. See [ARCHITECTURE.md](ARCHITECTURE.md) and [DATABASE.md](DATABASE.md) for queue, metadata, grouping, security, and migration details.

## Security notes

- Every family-scoped table has RLS. Cross-family reads should fail at the database, not just the UI.
- Media object keys are stored instead of public URLs. View URLs are signed only for keys that already belong to that family.
- Object keys must start with `families/<family_id>/`.
- Search engines are told not to index the app (`robots.ts`).

## Applying a new migration later

Add a file under `supabase/migrations/` and run it the same way as `0001_init.sql`. Do not edit applied migrations in production; add a new numbered file so existing data is preserved.
