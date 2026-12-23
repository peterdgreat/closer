import { RELATIONSHIP_OPTIONS } from "@/lib/database.types";

function relationshipLabel(value: string): string {
  return RELATIONSHIP_OPTIONS.find((option) => option.value === value)?.label ?? "a relative";
}

export default function InviteExpired({
  title,
  message,
}: {
  title: string;
  message: string;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-12">
      <h1 className="text-3xl font-extrabold text-ink-900">{title}</h1>
      <p className="mt-4 text-xl leading-relaxed text-ink-700">{message}</p>
      <a className="btn-primary mt-6" href="/login">Sign in to Closer</a>
      <a className="btn-secondary mt-3" href="mailto:?subject=New%20Closer%20invitation&body=Please%20send%20me%20a%20new%20Closer%20invitation.">Ask the parent by email</a>
    </main>
  );
}

export { relationshipLabel };
