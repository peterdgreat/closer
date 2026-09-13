import { cn } from "@/lib/utils";

type LogoProps = {
  variant?: "terracotta" | "cream";
  showWordmark?: boolean;
  className?: string;
};

export function Logo({ variant = "terracotta", showWordmark = false, className }: LogoProps) {
  const colorClass = variant === "cream" ? "text-cream" : "text-terracotta";
  return (
    <span className={cn("inline-flex items-center gap-2", colorClass, className)}>
      <svg viewBox="0 0 236 236" className="h-8 w-8 shrink-0" role="img" aria-label="Closer">
        <g transform="translate(18,18)" fill="none" stroke="currentColor" strokeWidth="26" strokeLinecap="round">
          <path d="M157.34 140.15 A70 70 0 0 1 100 170 A70 70 0 0 1 30 100 A70 70 0 0 1 100 30 A70 70 0 0 1 157.34 59.85" />
          <circle cx="157.34" cy="140.15" r="15" fill="currentColor" stroke="none" />
          <circle cx="157.34" cy="59.85" r="15" fill="currentColor" stroke="none" />
        </g>
      </svg>
      {showWordmark ? <span className="font-serif text-2xl font-semibold tracking-tight">Closer</span> : null}
    </span>
  );
}
