# Closer — Product Context

You are working on an existing product called **Closer**.

Closer is a private family platform designed primarily for parents with babies/young children whose relatives, especially grandparents, live far away.

The original problem came from a real situation: new parents are taking care of their baby while the grandparents live abroad. Almost every day, the grandparents ask the parents to "send his picture" or "send his video." WhatsApp works for communication, but this becomes repetitive, fragmented, and doesn't create an organized long-term family memory.

Closer's core idea is:

**Parents share once → distant family stays involved → family interactions become memories.**

Closer is NOT intended to become another public social network.

There are:

* No public profiles
* No followers
* No discoverability
* No advertising around children's photos
* No engagement-ranking feed

The product principles are:

1. Privacy first
2. Extremely easy for grandparents
3. Minimal work for parents
4. Family presence rather than social media
5. Memories should become more valuable over time
6. Baby/child media must never be publicly accessible by default
7. Mobile-first UX
8. Build incrementally and avoid unnecessary complexity

Core technology:

* Next.js
* TypeScript
* Supabase
* PostgreSQL
* Supabase Authentication
* Supabase Row Level Security
* Cloudflare R2 for media storage
* Signed uploads/downloads for private media
* Mobile-first responsive web application/PWA

The application should use clean architecture and remain extensible for later versions.

IMPORTANT DEVELOPMENT RULE:

Before implementing anything, inspect the existing repository and understand everything already implemented.

Never rebuild working functionality unnecessarily.

Never remove previous functionality unless there is a technical reason and the change is explained.

Reuse existing components, database structures, utilities, design patterns, authentication mechanisms, and APIs whenever appropriate.

Database migrations must preserve existing user data.

Security and privacy are especially important because this application stores children's photos and videos.

Every new version must be backwards compatible with the functionality delivered in previous versions unless explicitly stated otherwise.
