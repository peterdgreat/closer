# Private family journey

Use the development Supabase project, a private development R2 bucket and separate browser profiles for the two test identities. Run npm ci, configure the ignored .env.dev using .env.example and start npm run dev. Check that the actual callback origin matches the Supabase redirect allowlist and that the same origin is allowed for R2 PUT requests. Use only synthetic media. Never record invitation tokens, cookies, signed URLs, emails, object keys or child details.

| Check | Expected evidence |
|---|---|
| Parent signs in via email link | Authenticated onboarding opens after callback |
| Parent creates a family and invites a relative | One family and child, preview shows no names |
| Relative uses Google sign-in | Returns to invitation, accepts once, sees the intended family |
| Parent posts a test photo and short video | Both complete and remain visible after reload |
| Relative plays the video, reacts and comments | Parent sees the interaction, relative cannot edit the memory |
| Parent removes the relative | Relative cannot refresh media URLs, comment or react after refresh |
| Remaining parent deletes the memory | No new signed URLs, including previews, even before object cleanup |

Record build SHA, browser version, OS, role, check, timestamp and result. Repeat in Safari on iOS and Chrome on Android. Test a second playback after 10 minutes, background and resume, slow connectivity and installed mode. Record any existing link that works until its original expiry separately from attempts to issue a new URL.

Use the app to remove test content. Verify storage cleanup separately. Never run a bulk seed or reset against a shared environment.
