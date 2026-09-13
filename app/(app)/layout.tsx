import Link from "next/link";
import { getCurrentFamily } from "@/lib/family";
import { Images, Users, User, PlusCircle } from "lucide-react";
import { NavItem } from "./NavItem";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const family = await getCurrentFamily();

  return (
    <div className="mx-auto min-h-dvh max-w-lg bg-cream-50 pb-24 shadow-2xl shadow-ink-900/5 ring-1 ring-ink-900/5">
      <header className="border-b border-cream-200 bg-cream-50/80 px-5 py-4 backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <Link href="/home" className="group flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-forest-700 text-white transition-transform group-active:scale-95">
              <span className="text-lg font-black leading-none">C</span>
            </div>
            <span className="text-xl font-black tracking-tight text-ink-900">
              Closer
            </span>
          </Link>
          
          <div className="flex items-center gap-2">
            {/* Action items could go here */}
          </div>
        </div>
      </header>
      
      <div className="relative z-0">
        {children}
      </div>

      {family ? (
        <nav
          className="fixed bottom-0 left-0 right-0 z-40 border-t border-cream-200 bg-cream-50/90 pb-safe backdrop-blur-lg"
          aria-label="Main navigation"
        >
          <div className="mx-auto flex max-w-lg items-stretch justify-around px-2 py-1">
            <NavItem href="/home" label="Memory Lane" icon={<Images className="h-6 w-6" />} />
            {family.isParent && (
              <NavItem 
                href="/moments/new" 
                label="Add memory" 
                icon={<PlusCircle className="h-6 w-6" />} 
                primary 
              />
            )}
            <NavItem href="/family" label="Family" icon={<Users className="h-6 w-6" />} />
            <NavItem href="/profile" label="Profile" icon={<User className="h-6 w-6" />} />
          </div>
        </nav>
      ) : null}
    </div>
  );
}

