"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface NavItemProps {
  href: string;
  label: string;
  icon: ReactNode;
  primary?: boolean;
}

export function NavItem({ href, label, icon, primary }: NavItemProps) {
  const pathname = usePathname();
  const active = pathname === href;

  if (primary) {
    return (
      <Link
        href={href}
        className="group relative flex min-h-tap min-w-0 flex-1 flex-col items-center justify-center py-2"
        aria-current={active ? "page" : undefined}
      >
        <div
          className={cn(
            "flex h-12 w-12 items-center justify-center rounded-2xl transition-colors duration-200 shadow-premium",
            active
              ? "bg-forest-700 text-white ring-2 ring-forest-800 ring-offset-2"
              : "bg-forest-600 text-white group-hover:bg-forest-700 group-active:brightness-90"
          )}
        >
          {icon}
        </div>
        <span
          className={cn(
            "mt-1 [overflow-wrap:anywhere] text-center text-sm font-bold leading-tight",
            active ? "text-forest-800" : "text-ink-500"
          )}
        >
          {label}
        </span>
      </Link>
    );
  }

  return (
    <Link
      href={href}
      className="group flex min-h-tap min-w-0 flex-1 flex-col items-center justify-center py-2 transition-colors"
      aria-current={active ? "page" : undefined}
    >
      <div
        className={cn(
          "flex h-10 w-10 items-center justify-center rounded-xl transition-colors duration-200",
          active
            ? "bg-forest-50 text-forest-800"
            : "text-ink-500 group-hover:bg-cream-100 group-active:brightness-90"
        )}
      >
        {icon}
      </div>
      <span
        className={cn(
          "mt-1 [overflow-wrap:anywhere] text-center text-sm font-bold leading-tight transition-colors",
          active ? "text-forest-800" : "text-ink-500"
        )}
      >
        {label}
      </span>
    </Link>
  );
}
