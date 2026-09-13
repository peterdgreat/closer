import { cn } from "@/lib/utils";
import Link from "next/link";
import { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: {
    label: string;
    href: string;
  };
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-[2.5rem] bg-white p-8 text-center shadow-premium ring-1 ring-cream-200/50",
        className
      )}
    >
      {icon && (
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-cream-50 text-forest-700">
          {icon}
        </div>
      )}
      <h3 className="text-xl font-bold text-ink-900">{title}</h3>
      <p className="mt-2 max-w-xs text-base text-ink-700">{description}</p>
      {action && (
        <Link href={action.href} className="btn-primary mt-6">
          {action.label}
        </Link>
      )}
    </div>
  );
}
