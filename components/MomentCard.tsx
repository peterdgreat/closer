"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { REACTION_EMOJIS, type ReactionEmoji } from "@/lib/database.types";
import type { TimelineMoment } from "@/components/Timeline";
import { memoryActionLabel } from "@/lib/memory-lane";
import { formatChildAgeAt } from "@/lib/age";
import { interactionError, shouldRenewView } from "@/lib/viewer-recovery";
import { DeleteMomentDialog } from "@/components/DeleteMomentDialog";
import { EditMomentModal } from "@/components/EditMomentModal";

function formatWhen(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function wasEdited(createdAt: string, updatedAt: string | null): boolean {
  if (!updatedAt) return false;
  const diffMs = new Date(updatedAt).getTime() - new Date(createdAt).getTime();
  return diffMs > 60 * 1000; // > 1 minute difference counts as edited
}

import { MediaViewer } from "@/components/ui/MediaViewer";
import { Toast, useToast } from "@/components/ui/Toast";
import { fetchViewUrls } from "@/lib/upload-client";
import { MessageCircle, Heart, Trash2, Edit3, X, Play } from "lucide-react";
import { cn } from "@/lib/utils";

export function MomentCard({
  moment,
  featured = false,
  urls,
  isParent,
  currentUserId,
  canEdit,
  onUpdated,
  onDeleted,
  onNewUrls,
  className,
  displayMedia,
}: {
  moment: TimelineMoment;
  featured?: boolean;
  urls: Record<string, string>;
  isParent: boolean;
  currentUserId: string;
  canEdit: boolean;
  onUpdated: (updated: TimelineMoment, allUrls: Record<string, string>) => void;
  onDeleted: (momentId: string) => void;
  onNewUrls?: (urls: Record<string, string>) => void;
  className?: string;
  displayMedia?: TimelineMoment["media"];
}) {
  const { toast, showToast, hideToast } = useToast();
  const [reactions, setReactions] = useState(moment.reactions);
  const [comments, setComments] = useState(moment.comments);
  const [draft, setDraft] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [inPrefetchZone, setInPrefetchZone] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const [displayAttempt, setDisplayAttempt] = useState(0);
  const [displayError, setDisplayError] = useState(false);
  const [displayUrls, setDisplayUrls] = useState<Record<string,string>>({});

  const viewRequestedAt = useRef(0);
  const renewed = useRef(false);

  function recoverView() {
    if (!shouldRenewView(viewRequestedAt.current, renewed.current, Date.now())) {
      setDisplayError(true);
      return;
    }
    renewed.current = true;
    setDisplayUrls({});
    setDisplayAttempt(n => n + 1);
  }

  const retryAt = useRef(new Map<string, number>());
  function recoverThumbnail(key: string) {
    if (!onNewUrls || Date.now() < (retryAt.current.get(key) ?? 0)) return;
    // Keep the tile clickable if storage is unavailable, and bound retries.
    retryAt.current.set(key, Date.now() + 60_000);
    void fetchViewUrls(moment.family_id, [key], { purpose: "thumbnail" })
      .then(onNewUrls)
      .catch(() => { /* Opening the viewer requests fresh authorization. */ });
  }

  const counts = useMemo(() => {
    const next: Record<ReactionEmoji, number> = { "❤️": 0, "😍": 0, "😂": 0, "🥹": 0 };
    for (const reaction of reactions) next[reaction.emoji] += 1;
    return next;
  }, [reactions]);

  const mine = reactions.find((reaction) => reaction.user_id === currentUserId)?.emoji ?? null;

  const edited = wasEdited(moment.created_at, moment.updated_at);
  const ageLabel = formatChildAgeAt(moment.child_date_of_birth, moment.occurred_at);
  const galleryMedia = displayMedia ?? moment.media;
  const reactionSummary = Object.entries(counts).filter(([, count]) => count > 0);

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const connection = (navigator as Navigator & {
      connection?: { effectiveType?: string; saveData?: boolean };
    }).connection;
    const viewportMultiplier = connection?.saveData || connection?.effectiveType === "2g"
      ? 0.75
      : connection?.effectiveType === "3g"
        ? 1.5
        : 2.5;
    const rootMargin = `${Math.round(window.innerHeight * viewportMultiplier)}px 0px`;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setInPrefetchZone(true);
      },
      { rootMargin, threshold: 0 },
    );
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inPrefetchZone) return;
    for (const item of galleryMedia.filter((item) => item.kind === "image")) {
      const url = urls[item.object_key];
      if (!url) continue;
      const preload = new Image();
      preload.decoding = "async";
      preload.src = url;
    }
  }, [galleryMedia, inPrefetchZone, urls]);

  useEffect(() => {
    if (viewerIndex === null || moment.media.length === 0) return;
    let active = true;
    const keys = moment.media.map(item => item.object_key);
    setDisplayError(false);
    setDisplayUrls({});
    viewRequestedAt.current = Date.now();
    void fetchViewUrls(moment.family_id, keys, { purpose: "display" })
      .then(result => {
        if (!active) return;
        if (keys.some(key => !result[key])) setDisplayError(true);
        else setDisplayUrls(result);
      })
      .catch(() => { if (active) setDisplayError(true); });
    return () => { active = false; };
  }, [moment.family_id, moment.media, viewerIndex, displayAttempt]);

  const viewerMedia = useMemo(() => moment.media.map(item => ({
    id: item.id, kind: item.kind, url: displayUrls[item.object_key],
  })).filter(item => item.url), [displayUrls, moment.media]);

  async function setReaction(emoji: ReactionEmoji) {
    const supabase = createClient();
    const nextEmoji = mine === emoji ? null : emoji;
    if (!nextEmoji) {
      const { error: deleteError } = await supabase
        .from("reactions")
        .delete()
        .eq("moment_id", moment.id)
        .eq("user_id", currentUserId)
        .select("moment_id").single();
      if (deleteError) {
        showToast(interactionError("remove reaction", deleteError.code), "error");
        return;
      }
      setReactions((current) => current.filter((row) => row.user_id !== currentUserId));
      return;
    }

    const { error: upsertError } = await supabase.from("reactions").upsert(
      {
        moment_id: moment.id,
        family_id: moment.family_id,
        user_id: currentUserId,
        emoji: nextEmoji,
      },
      { onConflict: "moment_id,user_id" },
    );
    if (upsertError) {
      showToast(interactionError("save reaction", upsertError.code), "error");
      return;
    }
    setReactions((current) => {
      const without = current.filter((row) => row.user_id !== currentUserId);
      return [...without, { user_id: currentUserId, emoji: nextEmoji }];
    });
  }

  async function addComment(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    const supabase = createClient();
    const { data, error: insertError } = await supabase
      .from("comments")
      .insert({
        moment_id: moment.id,
        family_id: moment.family_id,
        user_id: currentUserId,
        body,
      })
      .select("id, user_id, body, created_at")
      .single();
    if (insertError || !data) {
      showToast(interactionError("add comment", insertError?.code), "error");
      return;
    }
    setComments((current) => [
      ...current,
      { ...data, author_name: "You" },
    ]);
    setDraft("");
  }

  async function removeComment(id: string) {
    const supabase = createClient();
    const { error: deleteError } = await supabase.from("comments").delete().eq("id", id).select("id").single();
    if (deleteError) {
      showToast(interactionError("remove comment", deleteError.code), "error");
      return;
    }
    setComments((current) => current.filter((comment) => comment.id !== id));
    showToast("Comment removed");
  }

  async function confirmDelete() {
    const supabase = createClient();
    const response = await fetch(`/api/moments?momentId=${encodeURIComponent(moment.id)}`, {
      method: "DELETE",
    });
    const payload = (await response.json()) as { ok?: boolean; error?: string };
    if (!response.ok || !payload.ok) {
      throw new Error(payload.error || "Could not delete memory");
    }
    void supabase;
    onDeleted(moment.id);
    showToast("Memory deleted");
  }

  return (
    <>
      <article ref={cardRef} className={cn("group relative min-w-0", featured && "col-span-2 sm:col-span-3", className)}>
        <button
          type="button"
          className={cn(
            "relative block w-full overflow-hidden rounded-[1.75rem] bg-cream-100 text-left shadow-sm ring-1 ring-cream-200 transition duration-300 hover:-translate-y-0.5 hover:shadow-premium focus:outline-none focus:ring-2 focus:ring-forest-700 focus:ring-offset-2",
            featured ? "aspect-[16/9]" : "aspect-square",
          )}
          onClick={() => { renewed.current = false; setDisplayUrls({}); setDisplayError(false); setViewerIndex(0); }}
          aria-label={`Open memory from ${formatWhen(moment.occurred_at)}`}
        >
          {galleryMedia.map((item) => {
              const src = urls[item.object_key];
              return (
                <div
                  key={item.id}
                  className={cn(
                    "absolute inset-0 overflow-hidden",
                  )}
                >
                  {src ? (
                    <>
                      {item.placeholder_data_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.placeholder_data_url} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-105 object-cover blur-md" />
                      )}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={src}
                        onError={() => recoverThumbnail(item.object_key)}
                        alt=""
                        loading={featured || inPrefetchZone ? "eager" : "lazy"}
                        decoding="async"
                        fetchPriority={featured ? "high" : "auto"}
                        sizes="(max-width: 768px) 50vw, (max-width: 1200px) 33vw, 25vw"
                        className={cn(
                          "relative h-full w-full object-cover transition-opacity duration-300 motion-reduce:transition-none",
                          featured ? "object-top" : "object-center",
                        )}
                      />
                    </>
                  ) : (
                    item.placeholder_data_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.placeholder_data_url} alt="" aria-hidden="true" className="h-full w-full scale-105 object-cover blur-md" />
                    ) : <div className="h-full w-full animate-shimmer" />
                  )}

                  {item.kind === "video" && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md">
                        <Play className="ml-1 h-5 w-5 fill-current" aria-hidden="true" />
                      </div>
                    </div>
                  )}

                  {featured && (
                    <div className="absolute inset-0 bg-gradient-to-t from-ink-900/60 via-ink-900/10 to-transparent" />
                  )}

                  {featured && (
                    <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 sm:p-5">
                      <div className="max-w-[70%]">
                        <p className="text-xl font-black leading-tight text-white sm:text-2xl">
                          {moment.caption || moment.child_name}
                        </p>
                      </div>
                    </div>
                  )}

                  {(reactions.length > 0 || comments.length > 0) && (
                    <div className="absolute inset-x-3 bottom-3 flex items-center justify-end gap-1.5">
                      {reactions.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
                          {reactionSummary.map(([emoji, count]) => (
                            <span key={emoji}>{emoji} {count}</span>
                          ))}
                        </span>
                      )}
                      {comments.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
                          <MessageCircle className="h-3 w-3" />
                          {comments.length}
                        </span>
                      )}
                    </div>
                  )}

                </div>
              );
            })}
        </button>
      </article>

      {viewerIndex !== null && (displayError || !viewerMedia.length) && (
        <div className="fixed inset-0 z-[100] bg-ink-900 p-6 pt-24 text-center text-white" role="status">
          {displayError ? <>
            <p>Could not open this memory. Check your connection or family access.</p>
            <button className="mt-4 min-h-12 rounded-xl bg-white px-6 font-bold text-ink-900"
              onClick={() => { renewed.current = false; setDisplayAttempt(n => n + 1); }}>Try again</button>
          </> : "Opening memory…"}
          <button className="ml-4 min-h-12 underline" onClick={() => setViewerIndex(null)}>Close</button>
        </div>
      )}
      <MediaViewer
        onUnavailable={recoverView}
        isOpen={viewerIndex !== null && !displayError && viewerMedia.length > 0}
        onClose={() => setViewerIndex(null)}
        media={viewerMedia}
        initialIndex={viewerIndex ?? 0}
      />

      {viewerIndex !== null && (
        <div className="fixed inset-x-0 bottom-0 z-[120] max-h-[48vh] overflow-y-auto border-t border-white/10 bg-ink-900/95 p-5 text-white shadow-2xl backdrop-blur-xl md:inset-x-auto md:right-0 md:top-0 md:w-[22rem] md:max-h-none md:border-l md:border-t-0 md:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-lg font-black">{moment.child_name}</p>
              <p className="mt-1 text-sm font-bold text-white/60">{ageLabel} · {formatWhen(moment.occurred_at)}</p>
            </div>
            <div className="flex gap-1">
              {canEdit && (
                <>
                  <button type="button" onClick={() => setEditOpen(true)} className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Edit memory"><Edit3 className="h-4 w-4" /></button>
                  <button type="button" onClick={() => setDeleteOpen(true)} className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Delete memory"><Trash2 className="h-4 w-4" /></button>
                </>
              )}
              <button type="button" onClick={() => setViewerIndex(null)} className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close memory"><X className="h-5 w-5" /></button>
            </div>
          </div>
          {moment.caption && <p className="mt-5 text-base leading-relaxed text-white/90">{moment.caption}</p>}
          <p className="mt-4 text-xs font-bold text-white/50">Added by {moment.creator_name}{edited ? " · Edited" : ""}</p>
          <div className="mt-6 flex items-center gap-2 border-t border-white/10 pt-5">
            <button type="button" aria-label={memoryActionLabel("React", reactions.length)} aria-expanded={reactionsOpen} onClick={() => setReactionsOpen((open) => !open)} className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-sm font-bold hover:bg-white/15">
              {reactionSummary.length > 0 ? (
                reactionSummary.map(([emoji, count]) => <span key={emoji}>{emoji} {count}</span>)
              ) : (
                <><Heart className="h-4 w-4" /> React</>
              )}
            </button>
            <button type="button" aria-label={memoryActionLabel("Comments", comments.length)} aria-expanded={commentsOpen} onClick={() => setCommentsOpen((open) => !open)} className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-sm font-bold hover:bg-white/15">
              <MessageCircle className="h-4 w-4" /> {comments.length || "Comments"}
            </button>
          </div>
          {reactionsOpen && (
            <div className="mt-3 flex gap-2">
              {REACTION_EMOJIS.map((emoji) => (
                <button key={emoji} type="button" onClick={() => void setReaction(emoji)} className={cn("rounded-full px-3 py-2 text-lg", mine === emoji ? "bg-forest-600" : "bg-white/10 hover:bg-white/15")} aria-pressed={mine === emoji} aria-label={`React ${emoji}`}>
                  {emoji}
                </button>
              ))}
            </div>
          )}
          {commentsOpen && (
            <div className="mt-5 border-t border-white/10 pt-5">
              <div className="space-y-3">
                {comments.length === 0 ? <p className="text-sm text-white/50">No comments yet.</p> : comments.map((comment) => (
                  <div key={comment.id} className="flex items-start justify-between gap-3 text-sm"><div><span className="font-black">{comment.author_name}</span><span className="ml-2 text-white/75">{comment.body}</span></div>{(comment.user_id === currentUserId || isParent) && <button type="button" onClick={() => void removeComment(comment.id)} className="shrink-0 text-white/50 hover:text-white" aria-label="Delete comment"><Trash2 className="h-3.5 w-3.5" /></button>}</div>
                ))}
              </div>
              <form onSubmit={(event) => void addComment(event)} className="mt-4 flex gap-2">
                <label htmlFor={`comment-${moment.id}`} className="sr-only">Add a comment</label>
                <input id={`comment-${moment.id}`} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Write a comment..." maxLength={2000} className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2 text-sm text-white placeholder:text-white/40 outline-none focus:ring-2 focus:ring-forest-500" />
                <button type="submit" disabled={!draft.trim()} className="rounded-xl bg-forest-600 px-3 py-2 text-sm font-black disabled:opacity-40">Send</button>
              </form>
            </div>
          )}
        </div>
      )}


      <EditMomentModal
        open={editOpen}
        moment={moment}
        familyId={moment.family_id}
        childDateOfBirth={moment.child_date_of_birth}
        childName={moment.child_name}
        onClose={() => setEditOpen(false)}
        onSaved={(updated, newUrlsMap) => {
          setEditOpen(false);
          onUpdated(updated, newUrlsMap);
        }}
        onNewUrls={onNewUrls}
      />

      <DeleteMomentDialog
        open={deleteOpen}
        momentCaption={moment.caption}
        mediaCount={moment.media.length}
        onClose={() => setDeleteOpen(false)}
        onConfirm={confirmDelete}
      />

      {toast && (
        <Toast 
          message={toast.message} 
          type={toast.type} 
          onClose={hideToast} 
        />
      )}
    </>
  );
}
