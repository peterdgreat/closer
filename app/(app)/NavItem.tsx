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
        className="group relative flex flex-1 flex-col items-center justify-center py-2"
        aria-current={active ? "page" : undefined}
      >
        <div
          className={cn(
            "flex h-12 w-12 items-center justify-center rounded-2xl transition-all duration-200 shadow-premium",
            active
              ? "bg-forest-700 text-white scale-110"
              : "bg-forest-600 text-white group-hover:bg-forest-700 group-active:scale-95"
          )}
        >
          {icon}
        </div>
        <span
          className={cn(
            "mt-1 text-[10px] font-bold uppercase tracking-wider",
            active ? "text-forest-700" : "text-ink-500"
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
      className="group flex flex-1 flex-col items-center justify-center py-2 transition-colors"
      aria-current={active ? "page" : undefined}
    >
      <div
        className={cn(
          "flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-200",
          active
            ? "bg-forest-50 text-forest-700"
            : "text-ink-500 group-hover:bg-cream-100 group-active:scale-95"
        )}
      >
        {icon}
      </div>
      <span
        className={cn(
          "mt-1 text-[10px] font-bold uppercase tracking-wider transition-colors",
          active ? "text-forest-700" : "text-ink-500"
        )}
      >
        {label}
      </span>
    </Link>
  );
}
