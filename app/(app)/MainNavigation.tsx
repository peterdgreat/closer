"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export function MainNavigation({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = ref.current!;
    const shell = nav.parentElement!;
    const measure = () => shell.style.setProperty("--nav-height", nav.offsetHeight + "px");
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => {
      observer.disconnect();
      shell.style.removeProperty("--nav-height");
    };
  }, []);

  return (
    <nav
      ref={ref}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-cream-200 bg-cream-50 pb-[env(safe-area-inset-bottom)]"
      aria-label="Main navigation"
    >
      <div className="mx-auto flex max-w-lg items-stretch justify-around px-2 py-1">{children}</div>
    </nav>
  );
}
