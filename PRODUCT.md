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
31. Mobile-first UX with a premium, warm visual direction
32. Consistent use of polished empty, loading, and error states
33. Build incrementally and avoid unnecessary complexity
34. Targeted accessibility (WCAG 2.2 AA) for family members of all ages

## Design System (V0.1.2)

Closer uses a refined visual system designed to feel like a premium family album rather than a CRUD dashboard.

### Visual Tokens
- **Palette**: Warm cream (`#FFFbf5`), forest green (`#245540`), and deep ink (`#1C1712`).
- **Typography**: Nunito (sans) for a soft, readable feel. Display headings use black weights with tight tracking.
- **Surfaces**: `card-premium` with `4xl` (2rem) rounded corners and subtle `premium` shadows.
- **Interactions**: Tactile feedback (active scale-95) and smooth transitions.

### UX Patterns
- **App Shell**: Persistent bottom navigation for quick access to Home, Add Memory (Parents), Family, and Profile.
- **Memory Presentation**: Media-centric "Moments" that emphasize the child's age at the time of the memory.
- **Feedback**: Lightweight toasts for success and recoverable error states.
- **States**: Purpose-built `EmptyState`, `Skeleton`, and `MediaViewer` components.

## Core technology:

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

## V0.2 — Effortless Memories

V0.2 extends the existing Add Memory flow with a parent-controlled Memory Inbox. Parents can select multiple supported photos and videos, review deterministic date-based groups, correct dates, remove items, and add the groups to Memory Lane. Existing individual memory creation remains available.

The inbox never scans the camera roll or uploads unselected media. It does not use AI, face recognition, public media URLs, or automatic backup. See [ARCHITECTURE.md](ARCHITECTURE.md) for metadata precedence, grouping, queue behavior, and known browser limitations.

### V0.2.2 — Duplicate Memory Protection

Memory Inbox and individual Add Memory check exact SHA-256 fingerprints before upload. Duplicates within the selection and matches already fingerprinted in the active child's private Memory Lane are skipped by default, with an explicit Add anyway choice. This is exact-byte matching only; altered or visually similar copies are not guaranteed to match.
