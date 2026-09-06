import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export default async function LandingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect("/home");

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-12">
      <p className="text-sm font-semibold uppercase tracking-wide text-forest-700">Closer</p>
      <h1 className="mt-3 text-4xl font-extrabold leading-tight text-ink-900">
        Share baby moments once. Keep family close.
      </h1>
      <p className="mt-4 text-lg leading-relaxed text-ink-700">
        A private family space — not a social network. Parents share photos and videos.
        Grandparents and relatives can watch, react, and comment.
      </p>
      <Link href="/login" className="btn-primary mt-8 w-full">
        Sign in
      </Link>
    </main>
  );
}
