"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MemoryDialog } from "@/components/ui/MemoryDialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { MomentCard } from "@/components/MomentCard";
import type { MediaKind, ReactionEmoji } from "@/lib/database.types";
import { fetchViewUrls } from "@/lib/upload-client";
import { createClient } from "@/lib/supabase/client";
import { ArrowUp, Camera, AlertCircle } from "lucide-react";
import { compareMemoryOrder, groupMemoryLane } from "@/lib/memory-lane";
import { cn } from "@/lib/utils";
import { pollTimeline } from "@/lib/timeline-poll";
import { fetchApi, isAccessDenied } from "@/lib/api-client";

const PAGE_SIZE = 8;

type MemoryPeriod = { key: string; year: number; month: number; count: number };
type MomentCursor = { occurredAt: string; id: string };

function periodKey(dateLike: string): string {
  const date = new Date(dateLike);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: number, format: "long" | "short" = "long"): string {
  return new Intl.DateTimeFormat(undefined, { month: format, timeZone: "UTC" }).format(new Date(Date.UTC(2020, month - 1, 1)));
}

function compactPeriodLabel(period: MemoryPeriod | null): string {
  if (!period) return "Jump";
  return `${monthLabel(period.month, "short")} '${String(period.year).slice(-2)}`;
}

export type TimelineMoment = {
  id: string;
  family_id: string;
  child_id: string;
  child_name: string;
  child_date_of_birth: string;
  caption: string | null;
  created_at: string;
  occurred_at: string;
  updated_at: string | null;
  creator_id: string;
  creator_name: string;
  media: { id: string; object_key: string; kind: MediaKind; mime_type: string; placeholder_data_url: string | null }[];
  reactions: { user_id: string; emoji: ReactionEmoji }[];
  comments: {
    id: string;
    user_id: string;
    body: string;
    created_at: string;
    author_name: string;
  }[];
};

export function Timeline({
  familyId,
  childId,
  childDateOfBirth,
  childName,
  isParent,
  currentUserId,
  onMomentChanged,
  featuredAside,
}: {
  familyId: string;
  childId: string;
  childDateOfBirth: string;
  childName: string;
  isParent: boolean;
  currentUserId: string;
  onMomentChanged?: () => void;
  featuredAside?: ReactNode;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [moments, setMoments] = useState<TimelineMoment[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [cursor, setCursor] = useState<MomentCursor | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [showContinuationLoading, setShowContinuationLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [periods, setPeriods] = useState<MemoryPeriod[]>([]);
  const pickerTrigger = useRef<HTMLButtonElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState<string | null>(null);
  const [pendingJump, setPendingJump] = useState<string | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const handleAccessDenied = useCallback(() => setUnavailable(true), []);
  const [newMemoriesReady, setNewMemoriesReady] = useState(0);
  const updatesSince = useRef(new Date().toISOString());
  const initialLoadStarted = useRef(false);
  const periodObserver = useRef<IntersectionObserver | null>(null);
  const olderMemorySentinel = useRef<HTMLDivElement | null>(null);
  const loadingRef = useRef(false);

  useEffect(() => {
    const updateScrollTopVisibility = () => {
      setShowScrollTop(window.scrollY > window.innerHeight);
    };
    updateScrollTopVisibility();
    window.addEventListener("scroll", updateScrollTopVisibility, { passive: true });
    window.addEventListener("resize", updateScrollTopVisibility, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateScrollTopVisibility);
      window.removeEventListener("resize", updateScrollTopVisibility);
    };
  }, []);

  function scrollToTop() {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
  }

  useEffect(() => {
    if (!loading || moments.length === 0) {
      setShowContinuationLoading(false);
      return;
    }
    const timer = window.setTimeout(() => setShowContinuationLoading(true), 180);
    return () => window.clearTimeout(timer);
  }, [loading, moments.length]);

  const loadPage = useCallback(async (period?: MemoryPeriod, refresh = false) => {
    if (loadingRef.current || (!period && !hasMore && !refresh)) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    if (refresh) {
      setMoments([]);
      setUrls({});
      setCursor(null);
      setHasMore(true);
    }
    const supabase = createClient();

    let query = supabase
      .from("moments")
      .select("id, family_id, child_id, caption, created_at, occurred_at, updated_at, creator_id")
      .eq("family_id", familyId)
      .eq("child_id", childId)
      .is("deleted_at", null)
      .order("occurred_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(PAGE_SIZE);

    if (period) {
      const start = `${period.year}-${String(period.month).padStart(2, "0")}-01T00:00:00.000Z`;
      const endDate = new Date(Date.UTC(period.year, period.month, 1));
      query = query.gte("occurred_at", start).lt("occurred_at", endDate.toISOString());
    } else if (cursor && !refresh) {
      query = query.or(
        `occurred_at.lt.${cursor.occurredAt},and(occurred_at.eq.${cursor.occurredAt},id.lt.${cursor.id})`,
      );
    }

    const { data: rows, error: momentsError } = await query;
    if (momentsError) {
      if (momentsError.code === "42501") setUnavailable(true);
      setError("Could not load memories. Please try again.");
      setLoading(false);
      loadingRef.current = false;
      return;
    }

    const page = rows ?? [];
    if (!period && page.length < PAGE_SIZE) setHasMore(false);
    if (page.length === 0) {
      setLoading(false);
      loadingRef.current = false;
      return;
    }

    const ids = page.map((row) => row.id);
    const creatorIds = [...new Set(page.map((row) => row.creator_id))];

    const [{ data: media }, { data: reactions }, { data: comments }, { data: profiles }] = await Promise.all([
      supabase.from("media").select("id, moment_id, object_key, kind, mime_type, placeholder_data_url").in("moment_id", ids).order("sort_order"),
      supabase.from("reactions").select("moment_id, user_id, emoji").in("moment_id", ids),
      supabase.from("comments").select("id, moment_id, user_id, body, created_at").in("moment_id", ids).order("created_at"),
      supabase.from("profiles").select("id, display_name").in("id", creatorIds),
    ]);

    const commentAuthorIds = [...new Set((comments ?? []).map((row) => row.user_id))];
    const { data: commentProfiles } =
      commentAuthorIds.length > 0
        ? await supabase.from("profiles").select("id, display_name").in("id", commentAuthorIds)
        : { data: [] as { id: string; display_name: string }[] };

    const nameById = new Map<string, string>();
    for (const profile of profiles ?? []) nameById.set(profile.id, profile.display_name);
    for (const profile of commentProfiles ?? []) nameById.set(profile.id, profile.display_name);

    const nextMoments: TimelineMoment[] = page.map((row) => ({
      id: row.id,
      family_id: row.family_id,
      child_id: row.child_id,
      child_name: childName,
      child_date_of_birth: childDateOfBirth,
      caption: row.caption,
      created_at: row.created_at,
      occurred_at: row.occurred_at,
      updated_at: row.updated_at ?? null,
      creator_id: row.creator_id,
      creator_name: nameById.get(row.creator_id) || "Family",
      media: (media ?? [])
        .filter((item) => item.moment_id === row.id)
        .map((item) => ({
          id: item.id,
          object_key: item.object_key,
          kind: item.kind,
          mime_type: item.mime_type,
          placeholder_data_url: item.placeholder_data_url,
        })),
      reactions: (reactions ?? [])
        .filter((item) => item.moment_id === row.id)
        .map((item) => ({ user_id: item.user_id, emoji: item.emoji })),
      comments: (comments ?? [])
        .filter((item) => item.moment_id === row.id)
        .map((item) => ({
          id: item.id,
          user_id: item.user_id,
          body: item.body,
          created_at: item.created_at,
          author_name: nameById.get(item.user_id) || "Family",
        })),
    }));

    setMoments((current) => {
      const byId = new Map(current.map((moment) => [moment.id, moment]));
      for (const moment of nextMoments) byId.set(moment.id, moment);
      return [...byId.values()].sort(compareMemoryOrder);
    });
    if (!period) {
      const last = page[page.length - 1];
      setCursor({ occurredAt: last.occurred_at, id: last.id });
    }
    setLoading(false);
    loadingRef.current = false;

    const keys = nextMoments.flatMap((moment) => moment.media.map((item) => item.object_key));
    void fetchViewUrls(familyId, keys, { purpose: "thumbnail" })
      .then((signed) => setUrls((current) => ({ ...current, ...signed })))
      .catch((urlError) => {
        if (isAccessDenied(urlError)) setUnavailable(true);
        else setError("Could not load photos");
      });
  }, [cursor, familyId, childId, hasMore, childDateOfBirth, childName]);

  const refreshTimeline = useCallback(() => {
    if (loadingRef.current) return;
    updatesSince.current = new Date().toISOString();
    setNewMemoriesReady(0);
    void loadPage(undefined, true);
    const params = new URLSearchParams({ familyId, childId });
    void fetchApi<{ periods: MemoryPeriod[] }>(`/api/moments/periods?${params.toString()}`, {}, "Could not load date navigation")
      .then(({ periods: available }) => setPeriods(available))
      .catch((error) => {
        if (isAccessDenied(error)) setUnavailable(true);
        else setError("Could not refresh memory dates");
      });
  }, [childId, familyId, loadPage]);

  useEffect(() => {
    if (unavailable) return;
    const onMemoryAdded = () => {
      setNewMemoriesReady((count) => count + 1);
    };
    window.addEventListener("closer:memory-added", onMemoryAdded);
    let active = true;
    const checkForUpdates = async () => {
      if (!active || document.visibilityState !== "visible") return;
      const params = new URLSearchParams({
        familyId,
        childId,
        since: updatesSince.current,
      });
      const result = await pollTimeline(params);
      if (!active) return;
      if (result.state === "unavailable") {
        setUnavailable(true);
      } else if (result.state === "current" && result.count > 0) {
        setNewMemoriesReady((current) => Math.max(current, result.count));
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void checkForUpdates();
    };
    void checkForUpdates();
    const poll = window.setInterval(() => void checkForUpdates(), 30_000);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("closer:memory-added", onMemoryAdded);
    };
  }, [childId, familyId, unavailable]);

  useEffect(() => {
    if (initialLoadStarted.current) return;
    initialLoadStarted.current = true;
    void loadPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const params = new URLSearchParams({ familyId, childId });
    void fetchApi<{ periods: MemoryPeriod[] }>(`/api/moments/periods?${params.toString()}`, {}, "Could not load date navigation")
      .then(({ periods: available }) => {
        setPeriods(available);
        const requestedYear = Number(searchParams.get("year"));
        const requestedMonth = Number(searchParams.get("month"));
        const requested = available.find((period) => period.year === requestedYear && period.month === requestedMonth);
        if (requested) {
          setSelectedPeriod(requested.key);
          setPendingJump(requested.key);
        } else if (available[0]) {
          setSelectedPeriod(available[0].key);
        }
      })
      .catch((periodError) => {
        if (isAccessDenied(periodError)) setUnavailable(true);
        else setError("Could not load date navigation");
      });
  }, [familyId, childId, searchParams]);

  useEffect(() => {
    const sentinel = olderMemorySentinel.current;
    if (!sentinel || !hasMore) return;
    const connection = (navigator as Navigator & {
      connection?: { effectiveType?: string; saveData?: boolean };
    }).connection;
    const viewportMultiplier = connection?.saveData || connection?.effectiveType === "2g"
      ? 1
      : connection?.effectiveType === "3g"
        ? 1.75
        : 2.5;
    const rootMargin = `${Math.round(window.innerHeight * viewportMultiplier)}px 0px`;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void loadPage();
      },
      { rootMargin, threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadPage]);

  function handleMomentUpdated(updated: TimelineMoment) {
    setMoments((current) =>
      current
        .map((m) => (m.id === updated.id ? updated : m))
        .sort(compareMemoryOrder),
    );
    void onMomentChanged?.();
  }

  function handleMomentDeleted(momentId: string) {
    setMoments((current) => current.filter((m) => m.id !== momentId));
    void onMomentChanged?.();
  }

  const handleNewMediaUrls = useCallback((newUrls: Record<string, string>) => {
    setUrls((current) => ({ ...current, ...newUrls }));
  }, []);

  const chapters = useMemo(
    () => groupMemoryLane(moments, childDateOfBirth),
    [moments, childDateOfBirth],
  );

  const periodsByYear = useMemo(() => {
    const grouped = new Map<number, MemoryPeriod[]>();
    for (const period of periods) {
      const yearPeriods = grouped.get(period.year) ?? [];
      yearPeriods.push(period);
      grouped.set(period.year, yearPeriods);
    }
    return [...grouped.entries()].sort(([a], [b]) => b - a);
  }, [periods]);

  const activePeriod = periods.find((period) => period.key === selectedPeriod) ?? periods[0] ?? null;
  const activeYear = activePeriod?.year ?? new Date().getFullYear();

  const updatePeriodUrl = useCallback((period: MemoryPeriod) => {
    router.replace(`/home?year=${period.year}&month=${period.month}`, { scroll: false });
  }, [router]);

  function updatePassivePeriodUrl(period: MemoryPeriod) {
    const url = new URL(window.location.href);
    url.searchParams.set("year", String(period.year));
    url.searchParams.set("month", String(period.month));
    window.history.replaceState(window.history.state, "", url);
  }

  function scrollToPeriod(period: MemoryPeriod) {
    const section = document.querySelector<HTMLElement>(`[data-memory-periods~="${period.key}"]`);
    if (section) {
      section.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      setPendingJump(null);
    }
  }

  function choosePeriod(period: MemoryPeriod) {
    setSelectedPeriod(period.key);
    setPickerOpen(false);
    setPendingJump(period.key);
    updatePeriodUrl(period);
    if (moments.some((moment) => periodKey(moment.occurred_at) === period.key)) {
      requestAnimationFrame(() => scrollToPeriod(period));
    } else {
      void loadPage(period);
    }
  }

  useEffect(() => {
    if (!pendingJump || loading) return;
    const period = periods.find((item) => item.key === pendingJump);
    if (!period) return;
    const section = document.querySelector<HTMLElement>(`[data-memory-periods~="${period.key}"]`);
    if (section) scrollToPeriod(period);
    else if (!moments.some((moment) => periodKey(moment.occurred_at) === period.key)) void loadPage(period);
  }, [chapters, loadPage, loading, moments, pendingJump, periods]);

  useEffect(() => {
    periodObserver.current?.disconnect();
    const sections = Array.from(document.querySelectorAll<HTMLElement>("[data-memory-period]"));
    if (sections.length === 0) return;

    periodObserver.current = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (!visible) return;
        const key = visible.target.getAttribute("data-memory-period");
        const period = periods.find((item) => item.key === key);
        if (!period || period.key === selectedPeriod) return;
        setSelectedPeriod(period.key);
        updatePassivePeriodUrl(period);
      },
      { rootMargin: "-18% 0px -62% 0px", threshold: 0 },
    );
    sections.forEach((section) => periodObserver.current?.observe(section));
    return () => periodObserver.current?.disconnect();
  }, [chapters, periods, selectedPeriod]);

  if (unavailable) {
    return (
      <section role="alert" className="px-5 py-8">
        <p>This timeline is no longer available. Check your account or family access.</p>
        <button type="button" className="mt-3 min-h-11 font-bold underline" onClick={() => window.location.replace("/home")}>
          Reload home
        </button>
      </section>
    );
  }

  if (moments.length === 0 && !loading && !error) {
    return (
      <div className="mt-4">
        {featuredAside ? <div className="mb-6 px-5">{featuredAside}</div> : null}
        {newMemoriesReady > 0 && (
          <div className="mx-5 mb-5 border-l-4 border-forest-700 bg-white px-4 py-3">
            <p role="status" aria-live="polite" className="text-sm font-bold text-ink-800">
              {newMemoriesReady} {newMemoriesReady === 1 ? "new memory is" : "new memories are"} ready.
            </p>
            <button type="button" onClick={refreshTimeline} disabled={loading} className="mt-2 min-h-11 rounded-lg px-3 text-sm font-extrabold text-forest-800 hover:bg-forest-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest-700 disabled:opacity-60">
              Refresh Memory Lane
            </button>
          </div>
        )}
        <EmptyState
          title="Your family's story starts here ❤️"
          className="[overflow-wrap:anywhere]"
          description={isParent ? `Add ${childName}’s first memory to the album.` : "When a parent adds a memory, it will appear here."}
          icon={<Camera className="h-8 w-8" />}
          action={isParent ? { label: "Add first memory", href: "/moments/new" } : undefined}
        />
      </div>
    );
  }

  return (
    <section className="mt-4 px-5 pb-12 [overflow-wrap:anywhere]" aria-live="polite">
      {newMemoriesReady > 0 && (
        <div className="mb-5 border-l-4 border-forest-700 bg-white px-4 py-3">
          <p role="status" aria-live="polite" className="text-sm font-bold text-ink-800">
            {newMemoriesReady} {newMemoriesReady === 1 ? "new memory is" : "new memories are"} ready.
          </p>
          <button type="button" onClick={refreshTimeline} disabled={loading} className="mt-2 min-h-11 rounded-lg px-3 text-sm font-extrabold text-forest-800 hover:bg-forest-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest-700 disabled:opacity-60">
            Refresh Memory Lane
          </button>
        </div>
      )}
      {loading && moments.length === 0 ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Loading memories">
          {[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="aspect-square rounded-2xl" />)}
        </div>
      ) : null}
      <div className="relative space-y-12 pl-5 before:absolute before:bottom-2 before:left-1 before:top-2 before:w-px before:bg-cream-300/80 sm:pl-8 sm:before:left-2">
        {chapters.map((chapter, chapterIndex) => (
          <section
            key={chapter.key}
            className="relative scroll-mt-24 space-y-4"
            data-memory-period={periodKey(chapter.moments[0]?.occurred_at ?? "")}
            data-memory-periods={[...new Set(chapter.moments.map((moment) => periodKey(moment.occurred_at)))].join(" ")}
          >
            <div className="relative pl-5 sm:pl-7">
              <span className="absolute -left-[1.2rem] top-1.5 h-2.5 w-2.5 rounded-full bg-forest-700 ring-4 ring-cream-50 sm:-left-[1.45rem]" aria-hidden="true" />
              {chapterIndex === 0 ? (
                <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                  {featuredAside}
                  {periods.length > 1 ? (
                    <div className="relative flex shrink-0 flex-col items-end">
                      <button
                        type="button"
                        ref={pickerTrigger}
                        onClick={() => setPickerOpen((open) => !open)}
                        className="flex min-h-tap items-center gap-1.5 rounded-full bg-cream-50/95 px-3 py-1.5 text-sm font-black text-ink-900 shadow-sm ring-1 ring-cream-200 backdrop-blur-md"
                        aria-haspopup="dialog"
                        aria-expanded={pickerOpen}
                        aria-label={activePeriod ? `Jump to ${monthLabel(activePeriod.month)} ${activePeriod.year}` : "Jump to a memory period"}
                      >
                        <span>{compactPeriodLabel(activePeriod)}</span>
                        <span aria-hidden="true">⌄</span>
                      </button>
                      {pickerOpen ? (
                        <MemoryDialog
                          trigger={pickerTrigger}
                          onDismiss={() => setPickerOpen(false)}
                          label="Jump to memories"
                          className="m-auto max-h-[85dvh] w-[min(28rem,92vw)] overflow-y-auto rounded-2xl bg-cream-50 p-4 shadow-2xl backdrop:bg-ink-900/40"
                        >
                          <div className="flex flex-wrap items-center justify-between">
                            <div>
                              <h2 className="mt-1 text-lg font-black text-ink-900">Jump to memories</h2>
                            </div>
                            <button type="button" onClick={() => setPickerOpen(false)} className="btn-ghost px-3 text-sm">Close</button>
                          </div>
                          <div className="mt-5 space-y-4 pb-1">
                            {periodsByYear.map(([year, yearPeriods]) => (
                              <div key={year} className="shrink-0 md:col-span-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const firstPeriod = yearPeriods[0];
                                    if (firstPeriod) choosePeriod(firstPeriod);
                                  }}
                                  className={cn("min-h-11 min-w-11 rounded-lg px-3 py-2 text-sm font-black", activeYear === year ? "bg-forest-700 text-white" : "bg-cream-100 text-ink-700")}
                                  aria-pressed={activeYear === year}
                                >
                                  {year}
                                </button>
                                <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,5rem),1fr))] gap-2">
                                  {yearPeriods.map((period) => (
                                    <button
                                      key={period.key}
                                      type="button"
                                      onClick={() => choosePeriod(period)}
                                      className={cn("min-h-tap min-w-11 rounded-lg px-2 py-2 text-sm font-bold", selectedPeriod === period.key ? "bg-forest-100 text-forest-800 ring-1 ring-forest-700" : "bg-white text-ink-700 ring-1 ring-cream-200")}
                                      aria-pressed={selectedPeriod === period.key}
                                      aria-label={`${monthLabel(period.month)} ${period.year}, ${period.count} photos and videos`}
                                    >
                                      {monthLabel(period.month, "short")}
                                      <span className="mt-0.5 block text-sm font-semibold text-ink-700">{period.count} items</span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </MemoryDialog>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
              <h2 className="font-serif text-2xl font-bold leading-tight text-ink-900 [overflow-wrap:anywhere]">
                {chapter.key.startsWith("month-") ? `${childName} at ${chapter.title}` : `${childName} · ${chapter.title}`}
              </h2>
              <p className="mt-1 text-base font-semibold text-ink-700">{chapter.rangeLabel}</p>
            </div>
            <div className={cn(
              "grid gap-3 pl-5 sm:pl-7 lg:grid-cols-3",
              chapter.moments.length === 1 ? "grid-cols-1" : "grid-cols-2",
            )}>
              {chapter.moments.flatMap((moment, momentIndex) =>
                moment.media.map((media) => (
                  <MomentCard
                    key={`${moment.id}-${media.id}`}
                    moment={moment}
                    featured={chapter.moments.length >= 3 && momentIndex === 0 && media.id === moment.media[0]?.id}
                    urls={urls}
                    isParent={isParent}
                    currentUserId={currentUserId}
                    canEdit={isParent || moment.creator_id === currentUserId}
                    onAccessDenied={handleAccessDenied}
                    onCommentsChange={(change) => setMoments((current) =>
                      current.map((item) => item.id === moment.id ? { ...item, comments: change(item.comments) } : item)
                    )}
                    onUpdated={handleMomentUpdated}
                    onDeleted={handleMomentDeleted}
                    onNewUrls={handleNewMediaUrls}
                    tileMedia={media}
                    memoryNumber={momentIndex + 1}
                  />
                )),
              )}
            </div>
          </section>
        ))}
      </div>

      {showContinuationLoading && (
        <div className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" aria-label="Loading older memories">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="aspect-square rounded-2xl" />
          ))}
        </div>
      )}

      {error ? (
        <div className="mt-8 flex items-center justify-center gap-3 rounded-2xl bg-clay-50 px-4 py-3 text-sm text-clay-600" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>We couldn&apos;t load older memories.</span>
          <button type="button" className="min-h-11 min-w-11 font-black underline underline-offset-2" onClick={() => void loadPage()}>
            Try again
          </button>
        </div>
      ) : null}

      {hasMore ? <div ref={olderMemorySentinel} className="h-8" aria-hidden="true" /> : null}

      {hasMore && !loading ? (
        <button
          type="button"
          className="sr-only mt-2 rounded-lg px-3 py-2 text-sm font-bold text-forest-800 focus:not-sr-only focus:block focus:min-h-11"
          onClick={() => void loadPage()}
        >
          Load older memories
        </button>
      ) : null}

      {!hasMore && moments.length > 0 && (
        <div className="mt-12 text-center">
          <p className="text-sm font-bold text-ink-500">
            The beginning of {childName}&apos;s story
          </p>
        </div>
      )}

      {showScrollTop ? (
        <button
          type="button"
          onClick={scrollToTop}
          className="fixed bottom-[calc(var(--nav-height,7rem)+1rem)] right-4 z-30 flex min-h-tap min-w-tap items-center justify-center rounded-full bg-forest-700 p-3 text-white shadow-premium transition hover:bg-forest-800 focus:outline-none focus:ring-2 focus:ring-forest-700 focus:ring-offset-2 md:right-[calc(50%-20rem)]"
          aria-label="Scroll to top of Memory Lane"
          title="Scroll to top"
        >
          <ArrowUp className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : null}
    </section>
  );
}

