import { RELATIONSHIP_OPTIONS } from "@/lib/database.types";

function relationshipLabel(value: string): string {
  return RELATIONSHIP_OPTIONS.find((option) => option.value === value)?.label ?? value;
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
    </main>
  );
}

export { relationshipLabel };
