import Link from "next/link";
import { getCurrentFamily } from "@/lib/family";
import { Images, Users, User, PlusCircle } from "lucide-react";
import { MainNavigation } from "./MainNavigation";
import { NavItem } from "./NavItem";
import { InstallCloserPrompt } from "@/components/InstallCloserPrompt";
import { OfflineNotice } from "@/components/OfflineNotice";
import { Logo } from "@/components/logo";
import { MemoryUploadQueueProvider } from "@/components/MemoryUploadQueue";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const family = await getCurrentFamily();

  return (
    <div className="mx-auto min-h-dvh max-w-lg bg-cream-50 pb-[calc(var(--nav-height,9rem)+1rem)] shadow-2xl shadow-ink-900/5 ring-1 ring-ink-900/5">
      <header className="border-b border-cream-200 bg-cream-50/80 px-5 py-4 backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <Link href="/home" className="group flex min-h-tap items-center gap-2">
            <Logo showWordmark className="transition-transform motion-safe:group-active:scale-95" />
          </Link>
          
          <div className="flex min-w-0 items-center gap-2">
            {family && <Link className="inline-flex min-h-tap min-w-0 max-w-40 items-center [overflow-wrap:anywhere] text-sm font-bold text-forest-800 underline" href="/family">
              {family.familyName} · {family.child?.name ?? "Family"}
            </Link>}
          </div>
        </div>
      </header>
      
      <MemoryUploadQueueProvider key={[family?.userId,family?.familyId,family?.child?.id].join(".")} userId={family?.userId ?? null} familyId={family?.familyId ?? null}>
        <div className="relative z-0">
          {children}
        </div>
      </MemoryUploadQueueProvider>

      {family ? <InstallCloserPrompt childName={family.child?.name} /> : null}
      <OfflineNotice />

      {family ? (
        <MainNavigation>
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
        </MainNavigation>
      ) : null}
    </div>
  );
}

