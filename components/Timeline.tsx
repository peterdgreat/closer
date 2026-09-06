"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { fetchViewUrls } from "@/lib/upload-client";
import type { MediaKind, ReactionEmoji } from "@/lib/database.types";
import { MomentCard } from "@/components/MomentCard";

const PAGE_SIZE = 8;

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
  media: { id: string; object_key: string; kind: MediaKind; mime_type: string }[];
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
  childDateOfBirth,
  childName,
  isParent,
  currentUserId,
  onMomentChanged,
}: {
  familyId: string;
  childId: string;
  childDateOfBirth: string;
  childName: string;
  isParent: boolean;
  currentUserId: string;
  onMomentChanged?: () => void;
}) {
  const [moments, setMoments] = useState<TimelineMoment[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(async () => {
    if (loading || !hasMore) return;
    setLoading(true);
    setError(null);
    const supabase = createClient();

    let query = supabase
      .from("moments")
      .select("id, family_id, child_id, caption, created_at, occurred_at, updated_at, creator_id")
      .eq("family_id", familyId)
      .is("deleted_at", null)
      .order("occurred_at", { ascending: false })
      .limit(PAGE_SIZE);

    if (cursor) {
      query = query.lt("occurred_at", cursor);
    }

    const { data: rows, error: momentsError } = await query;
    if (momentsError) {
      setError(momentsError.message);
      setLoading(false);
      return;
    }

    const page = rows ?? [];
    if (page.length < PAGE_SIZE) setHasMore(false);
    if (page.length === 0) {
      setLoading(false);
      return;
    }

    const ids = page.map((row) => row.id);
    const creatorIds = [...new Set(page.map((row) => row.creator_id))];

    const [{ data: media }, { data: reactions }, { data: comments }, { data: profiles }] = await Promise.all([
      supabase.from("media").select("id, moment_id, object_key, kind, mime_type").in("moment_id", ids).order("sort_order"),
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

    const keys = nextMoments.flatMap((moment) => moment.media.map((item) => item.object_key));
    try {
      const signed = await fetchViewUrls(familyId, keys);
      setUrls((current) => ({ ...current, ...signed }));
    } catch (urlError) {
      setError(urlError instanceof Error ? urlError.message : "Could not load photos");
    }

    setMoments((current) => [...current, ...nextMoments]);
    setCursor(page[page.length - 1].occurred_at);
    setLoading(false);
  }, [cursor, familyId, hasMore, loading, childDateOfBirth, childName]);

  useEffect(() => {
    void loadPage();
    // Initial load only; further pages are requested explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleMomentUpdated(updated: TimelineMoment) {
    setMoments((current) =>
      current
        .map((m) => (m.id === updated.id ? updated : m))
        .sort((a, b) => (a.occurred_at < b.occurred_at ? 1 : -1)),
    );
    void onMomentChanged?.();
  }

  function handleMomentDeleted(momentId: string) {
    setMoments((current) => current.filter((m) => m.id !== momentId));
    void onMomentChanged?.();
  }

  function handleNewMediaUrls(newUrls: Record<string, string>) {
    setUrls((current) => ({ ...current, ...newUrls }));
  }

  if (moments.length === 0 && !loading) {
    return (
      <p className="mt-8 rounded-2xl bg-white p-5 text-lg text-ink-700">
        No moments yet. When a parent shares a photo or video, it will show up here.
      </p>
    );
  }

  return (
    <section className="mt-8 space-y-6" aria-live="polite">
      {moments.map((moment) => (
        <MomentCard
          key={moment.id}
          moment={moment}
          urls={urls}
          isParent={isParent}
          currentUserId={currentUserId}
          canEdit={isParent || moment.creator_id === currentUserId}
          onUpdated={handleMomentUpdated}
          onDeleted={handleMomentDeleted}
          onNewUrls={handleNewMediaUrls}
        />
      ))}
      {error ? (
        <p className="text-lg text-clay-600" role="alert">
          {error}
        </p>
      ) : null}
      {hasMore ? (
        <button type="button" className="btn-secondary w-full" onClick={() => void loadPage()} disabled={loading}>
          {loading ? "Loading…" : "See earlier moments"}
        </button>
      ) : (
        <p className="text-center text-base text-ink-700">You&apos;re at the beginning.</p>
      )}
    </section>
  );
}
