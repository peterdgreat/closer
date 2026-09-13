import { cn } from "@/lib/utils";

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

export function Avatar({ src, name, size = "md", className }: AvatarProps) {
  const sizes = {
    sm: "h-8 w-8 text-xs",
    md: "h-12 w-12 text-sm",
    lg: "h-20 w-20 text-2xl",
    xl: "h-24 w-24 text-3xl",
  };

  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={`${name} profile photo`}
      className={cn(
        "rounded-full object-cover ring-2 ring-white shadow-sm",
        sizes[size],
        className
      )}
    />
  ) : (
    <div
      className={cn(
        "flex items-center justify-center rounded-full bg-forest-700 font-extrabold text-white ring-2 ring-white shadow-sm",
        sizes[size],
        className
      )}
      aria-hidden
    >
      {name.slice(0, 1).toUpperCase()}
    </div>
  );
}
