import Link from "next/link";
import { getCurrentFamily } from "@/lib/family";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const family = await getCurrentFamily();

  return (
    <div className="mx-auto min-h-dvh max-w-lg pb-24">
      <header className="sticky top-0 z-10 border-b border-cream-200 bg-cream-100/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-3">
          <Link href="/home" className="text-xl font-extrabold text-ink-900">
            Closer
          </Link>
          <form action="/auth/signout" method="post">
            <button type="submit" className="min-h-tap rounded-xl px-3 text-base font-semibold text-ink-700">
              Log out
            </button>
          </form>
        </div>
      </header>
      {children}
      {family ? (
        <nav
          className="fixed bottom-0 left-0 right-0 border-t border-cream-200 bg-cream-50/95 backdrop-blur"
          aria-label="Main navigation"
        >
          <div className="mx-auto flex max-w-lg">
            <NavItem href="/home" label="Home" />
            {family.isParent ? <NavItem href="/moments/new" label="Add" /> : null}
            <NavItem href="/family" label="Family" />
            <NavItem href="/profile" label="Profile" />
          </div>
        </nav>
      ) : null}
    </div>
  );
}

function NavItem({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="flex min-h-[64px] flex-1 items-center justify-center text-lg font-bold text-forest-800"
    >
      {label}
    </Link>
  );
}
