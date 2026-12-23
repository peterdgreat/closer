"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { REACTION_EMOJIS, type ReactionEmoji } from "@/lib/database.types";
import type { TimelineMoment } from "@/components/Timeline";
import { memoryActionLabel } from "@/lib/memory-lane";
import { formatChildAgeAt } from "@/lib/age";
import { interactionError, shouldRenewView } from "@/lib/viewer-recovery";
import { DeleteMomentDialog } from "@/components/DeleteMomentDialog";
import { EditMomentModal } from "@/components/EditMomentModal";

import { MemoryDialog } from "@/components/ui/MemoryDialog";
import { MediaViewer } from "@/components/ui/MediaViewer";
import { Toast, useToast } from "@/components/ui/Toast";
import { isAccessDenied } from "@/lib/api-client";
import { fetchViewUrls } from "@/lib/upload-client";
import { MessageCircle, Heart, Trash2, Edit3, X, Play } from "lucide-react";
import { cn } from "@/lib/utils";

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
  onAccessDenied,
  onCommentsChange,
  className,
  tileMedia,
  memoryNumber,
}: {
  moment: TimelineMoment;
  featured?: boolean;
  urls: Record<string, string>;
  isParent: boolean;
  currentUserId: string;
  canEdit: boolean;
  onUpdated: (updated: TimelineMoment, allUrls: Record<string, string>) => void;
  onDeleted: (momentId: string) => void;
  onAccessDenied?: () => void;
  onCommentsChange?: (change: (comments: TimelineMoment["comments"]) => TimelineMoment["comments"]) => void;
  onNewUrls?: (urls: Record<string, string>) => void;
  className?: string;
  tileMedia: TimelineMoment["media"][number];
  memoryNumber: number;
}) {
  const { toast, showToast, hideToast } = useToast();
  const [reactions, setReactions] = useState(moment.reactions);
  const [localComments, setLocalComments] = useState(moment.comments);
  const comments = onCommentsChange ? moment.comments : localComments;
  const updateComments = onCommentsChange ?? setLocalComments;
  const pendingComment = useRef<{ id: string; body: string } | null>(null);
  const submitting = useRef(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLInputElement>(null);
  const denyAccess = useCallback(() => {
    setSelectedId(null);
    setDisplayUrls({});
    setDeleteOpen(false);
    setEditOpen(false);
    onAccessDenied?.();
  }, [onAccessDenied]);
  const [sending, setSending] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const panelTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!editOpen && !deleteOpen && panelTrigger.current) {
      panelTrigger.current.focus({ preventScroll: true });
      panelTrigger.current = null;
    }
  }, [editOpen, deleteOpen]);

  const trigger = useRef<HTMLButtonElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const viewing = selectedId !== null;
  const missing = viewing && !moment.media.some((item) => item.id === selectedId);
  function closeViewer() {
    setSelectedId(null);
    setCommentsOpen(false);
    setDisplayUrls({});
  }
  const [commentsOpen, setCommentsOpen] = useState(false);
  useEffect(() => {
    if (viewing && commentsOpen) {
      composer.current?.focus({ preventScroll: true });
      const thread = threadRef.current;
      if (thread) thread.scrollTop = thread.scrollHeight;
    }
  }, [viewing, commentsOpen]);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [inPrefetchZone, setInPrefetchZone] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const [displayAttempt, setDisplayAttempt] = useState(0);
  const [displayError, setDisplayError] = useState(false);
  const [displayUrls, setDisplayUrls] = useState<Record<string, string>>({});

  const viewRequestedAt = useRef(0);
  const renewed = useRef(false);

  function recoverView() {
    if (!shouldRenewView(viewRequestedAt.current, renewed.current, Date.now())) {
      setDisplayError(true);
      return;
    }
    renewed.current = true;
    setDisplayUrls({});
    setDisplayAttempt((n) => n + 1);
  }

  const retryAt = useRef(new Map<string, number>());
  function recoverThumbnail(key: string) {
    if (!onNewUrls || Date.now() < (retryAt.current.get(key) ?? 0)) return;
    // Keep the tile clickable if storage is unavailable, and bound retries.
    retryAt.current.set(key, Date.now() + 60_000);
    void fetchViewUrls(moment.family_id, [key], { purpose: "thumbnail" })
      .then(onNewUrls)
      .catch((error) => {
        if (isAccessDenied(error)) denyAccess();
      });
  }

  const counts = useMemo(() => {
    const next: Record<ReactionEmoji, number> = { "❤️": 0, "😍": 0, "😂": 0, "🥹": 0 };
    for (const reaction of reactions) next[reaction.emoji] += 1;
    return next;
  }, [reactions]);

  const mine = reactions.find((reaction) => reaction.user_id === currentUserId)?.emoji ?? null;

  const edited = wasEdited(moment.created_at, moment.updated_at);
  const ageLabel = formatChildAgeAt(moment.child_date_of_birth, moment.occurred_at);
  const src = urls[tileMedia.object_key];
  const position = moment.media.findIndex((item) => item.id === tileMedia.id) + 1;
  const action = tileMedia.kind === "video" ? "Play video" : "Open photo";
  const ordinal = moment.media.length > 1 && position ? ` ${position} of ${moment.media.length}` : "";
  const reactionSummary = Object.entries(counts).filter(([, count]) => count > 0);

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const connection = (
      navigator as Navigator & {
        connection?: { effectiveType?: string; saveData?: boolean };
      }
    ).connection;
    const viewportMultiplier =
      connection?.saveData || connection?.effectiveType === "2g"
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
    const url = urls[tileMedia.object_key];
    if (tileMedia.kind !== "image" || !url) return;
    const preload = new Image();
    preload.decoding = "async";
    preload.src = url;
  }, [tileMedia, inPrefetchZone, urls]);

  useEffect(() => {
    if (!viewing || missing) return;
    let active = true;
    const keys = moment.media.map((item) => item.object_key);
    setDisplayError(false);
    setDisplayUrls({});
    viewRequestedAt.current = Date.now();
    void fetchViewUrls(moment.family_id, keys, { purpose: "display" })
      .then((result) => {
        if (!active) return;
        if (keys.some((key) => !result[key])) setDisplayError(true);
        else setDisplayUrls(result);
      })
      .catch((error) => {
        if (!active) return;
        if (isAccessDenied(error)) denyAccess();
        else setDisplayError(true);
      });
    return () => {
      active = false;
    };
  }, [moment.family_id, moment.media, viewing, missing, displayAttempt, denyAccess]);

  const viewerMedia = useMemo(
    () =>
      moment.media
        .map((item) => ({
          id: item.id,
          kind: item.kind,
          url: displayUrls[item.object_key],
        }))
        .filter((item) => item.url),
    [displayUrls, moment.media],
  );

  async function setReaction(emoji: ReactionEmoji) {
    const supabase = createClient();
    const nextEmoji = mine === emoji ? null : emoji;
    if (!nextEmoji) {
      const { error: deleteError } = await supabase
        .from("reactions")
        .delete()
        .eq("moment_id", moment.id)
        .eq("user_id", currentUserId)
        .select("moment_id")
        .single();
      if (deleteError) {
        if (deleteError.code === "42501") return denyAccess();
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
      if (upsertError.code === "42501") return denyAccess();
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
    if (!body || submitting.current) return;
    submitting.current = true;
    setSending(true);
    setCommentError(null);
    try {
      // A retry after a lost response must reuse the database primary key.
      if (pendingComment.current?.body !== body) pendingComment.current = { id: crypto.randomUUID(), body };
      const row = {
        ...pendingComment.current,
        moment_id: moment.id,
        family_id: moment.family_id,
        user_id: currentUserId,
      };
      const db = createClient();
      const fields = "id, user_id, body, created_at";
      const inserted = await db.from("comments").insert(row).select(fields).single();
      const { data, error } = inserted.error?.code === "23505"
        ? await db.from("comments").select(fields).eq("id", row.id).eq("moment_id", moment.id)
            .eq("family_id", moment.family_id).eq("user_id", currentUserId).single()
        : inserted;
      if (error?.code === "42501") return denyAccess();
      if (error || !data || data.body !== body) {
        setCommentError(interactionError("add comment", error?.code));
        return;
      }
      pendingComment.current = null;
      updateComments((current) => current.some((item) => item.id === data.id)
        ? current
        : [...current, { ...data, author_name: "You" }]);
      setDraft("");
    } catch {
      setCommentError(interactionError("add comment"));
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }

  async function removeComment(id: string) {
    const supabase = createClient();
    const { error: deleteError } = await supabase.from("comments").delete().eq("id", id).select("id").single();
    if (deleteError) {
      if (deleteError.code === "42501") return denyAccess();
      showToast(interactionError("remove comment", deleteError.code), "error");
      return;
    }
    updateComments((current) => current.filter((comment) => comment.id !== id));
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
      <article
        ref={cardRef}
        className={cn("group relative min-w-0", featured && "col-span-full", className)}
      >
        <button
          type="button"
          className={cn(
            "relative block w-full overflow-hidden rounded-[1.75rem] bg-cream-100 text-left shadow-sm ring-1 ring-cream-200 transition duration-300 motion-safe:hover:-translate-y-0.5 hover:shadow-premium focus:outline-none focus:ring-2 focus:ring-forest-700 focus:ring-offset-2",
            featured ? "aspect-[16/9]" : "aspect-square",
          )}
          onClick={() => {
            renewed.current = false;
            setDisplayUrls({});
            setDisplayError(false);
            setSelectedId(tileMedia.id);
          }}
          ref={trigger}
          aria-haspopup="dialog"
          aria-label={`${action}${ordinal}, ${formatWhen(moment.occurred_at)}, memory ${memoryNumber}`}
        >
          <div className="absolute inset-0 overflow-hidden">
            {src ? (
              <>
                {tileMedia.placeholder_data_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={tileMedia.placeholder_data_url}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 h-full w-full scale-105 object-cover blur-md"
                  />
                )}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  onError={() => recoverThumbnail(tileMedia.object_key)}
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
            ) : tileMedia.placeholder_data_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={tileMedia.placeholder_data_url}
                alt=""
                aria-hidden="true"
                className="h-full w-full scale-105 object-cover blur-md"
              />
            ) : (
              <div className="h-full w-full animate-shimmer" />
            )}

            {tileMedia.kind === "video" && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/80 text-white ring-2 ring-white backdrop-blur-md">
                  <Play className="ml-1 h-5 w-5 fill-current" aria-hidden="true" />
                </div>
              </div>
            )}

            {(reactions.length > 0 || comments.length > 0) && (
              <div className="absolute inset-x-2 bottom-2 flex flex-wrap items-center justify-end gap-1">
                {reactions.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/80 px-2 py-1 text-sm font-bold text-white backdrop-blur-sm">
                    {reactionSummary.map(([emoji, count]) => (
                      <span key={emoji}>
                        {emoji} {count}
                      </span>
                    ))}
                  </span>
                )}
                {comments.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/80 px-2 py-1 text-sm font-bold text-white backdrop-blur-sm">
                    <MessageCircle className="h-3 w-3" />
                    {comments.length}
                  </span>
                )}
              </div>
            )}
          </div>
        </button>
        {featured && moment.caption && (
          <p className="mt-2 line-clamp-2 text-base font-bold text-ink-900 [overflow-wrap:anywhere]">
            {moment.caption}
          </p>
        )}
      </article>

      {viewing && (
        <MemoryDialog
          trigger={trigger}
          onDismiss={() => {
            if (deleteOpen) setDeleteOpen(false);
            else if (editOpen) setEditOpen(false);
            else closeViewer();
          }}
        >
          <div inert={editOpen || deleteOpen} className="relative z-0">
            {(missing || displayError || !viewerMedia.length) && (
              <div
                className="fixed inset-x-0 top-0 bottom-[calc(var(--comments-height)+var(--keyboard-bottom))] overflow-auto md:bottom-[var(--keyboard-bottom)] md:right-[var(--panel-width)] z-[100] bg-ink-900 p-6 pt-12 text-center text-white"
                role="status"
              >
                {missing ? (
                  <p>This item is no longer available. Close to return to Memory Lane.</p>
                ) : displayError ? (
                  <>
                    <p>Could not open this memory. Check your connection or family access.</p>
                    <button
                      className="mt-4 min-h-12 rounded-xl bg-white px-6 font-bold text-ink-900"
                      onClick={() => {
                        renewed.current = false;
                        setDisplayAttempt((n) => n + 1);
                      }}
                    >
                      Try again
                    </button>
                  </>
                ) : (
                  "Opening memory…"
                )}
                <button className="ml-4 min-h-12 underline" onClick={closeViewer}>
                  Close
                </button>
              </div>
            )}
            {!missing && !displayError && viewerMedia.length > 0 && (
              <MediaViewer
                onUnavailable={recoverView}
                onClose={closeViewer}
                media={viewerMedia}
                currentId={selectedId}
                onSelect={setSelectedId}
                suspended={editOpen || deleteOpen}
              />
            )}
            {!missing && !displayError && viewerMedia.length > 0 && (
              <div className="fixed inset-x-0 bottom-[var(--keyboard-bottom)] z-[120] [overflow-wrap:anywhere] flex max-h-[var(--comments-height)] flex-col border-t border-white/10 bg-ink-900/95 text-white shadow-2xl backdrop-blur-xl md:inset-x-auto md:right-0 md:top-[var(--viewer-top)] md:w-[var(--panel-width)] md:max-h-none md:border-l md:border-t-0">
                <div ref={threadRef} className="min-h-0 grow overflow-y-auto overscroll-contain p-5 md:p-7">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-lg font-black">{moment.child_name}</p>
                      <p className="mt-1 text-sm font-bold text-white/80">
                        {ageLabel} · {formatWhen(moment.occurred_at)}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={(event) => {
                              panelTrigger.current = event.currentTarget;
                              setEditOpen(true);
                            }}
                            className="grid shrink-0 place-items-center rounded-lg p-2 text-white/90 hover:bg-white/10 hover:text-white"
                            aria-label="Edit memory"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(event) => {
                              panelTrigger.current = event.currentTarget;
                              setDeleteOpen(true);
                            }}
                            className="grid shrink-0 place-items-center rounded-lg p-2 text-white/90 hover:bg-white/10 hover:text-white"
                            aria-label="Delete memory"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={closeViewer}
                        className="grid shrink-0 place-items-center rounded-lg p-2 text-white/90 hover:bg-white/10 hover:text-white"
                        aria-label="Close memory"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>
                  </div>
                  {moment.caption && <p className="mt-5 text-base leading-relaxed text-white/90">{moment.caption}</p>}
                  <p className="mt-4 text-sm font-bold text-white/80">
                    Added by {moment.creator_name}
                    {edited ? " · Edited" : ""}
                  </p>
                  <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-white/10 pt-5">
                    <button
                      type="button"
                      aria-label={memoryActionLabel("React", reactions.length)}
                      aria-expanded={reactionsOpen}
                      onClick={() => setReactionsOpen((open) => !open)}
                      className="flex flex-wrap items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-sm font-bold hover:bg-white/15"
                    >
                      {reactionSummary.length > 0 ? (
                        reactionSummary.map(([emoji, count]) => (
                          <span key={emoji}>
                            {emoji} {count}
                          </span>
                        ))
                      ) : (
                        <>
                          <Heart className="h-4 w-4" /> React
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={memoryActionLabel("Comments", comments.length)}
                      aria-expanded={commentsOpen}
                      onClick={() => setCommentsOpen((open) => !open)}
                      className="flex flex-wrap items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-sm font-bold hover:bg-white/15"
                    >
                      <MessageCircle className="h-4 w-4" /> {comments.length || "Comments"}
                    </button>
                  </div>
                  {reactionsOpen && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {REACTION_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => void setReaction(emoji)}
                          className={cn(
                            "rounded-full px-3 py-2 text-lg",
                            mine === emoji ? "bg-forest-600" : "bg-white/10 hover:bg-white/15",
                          )}
                          aria-pressed={mine === emoji}
                          aria-label={`React ${emoji}`}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                  {commentsOpen && (
                    <div className="mt-5 border-t border-white/10 pt-5">
                      <div className="space-y-3">
                        {comments.length === 0 ? (
                          <p className="text-sm text-white/80">No comments yet.</p>
                        ) : (
                          comments.map((comment) => (
                            <div key={comment.id} className="flex items-start justify-between gap-3 text-sm">
                              <div>
                                <span className="font-black">{comment.author_name}</span>
                                <span className="mt-1 block text-white/80">{comment.body}</span>
                              </div>
                              {(comment.user_id === currentUserId || isParent) && (
                                <button
                                  type="button"
                                  onClick={() => void removeComment(comment.id)}
                                  className="grid shrink-0 place-items-center rounded-lg text-white/90 hover:bg-white/10 hover:text-white"
                                  aria-label="Delete comment"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
                {commentsOpen && (
                  <div className="shrink-0 bg-ink-900 px-3 pb-[env(safe-area-inset-bottom)]">
                    <form onSubmit={(event) => void addComment(event)} className="flex gap-2 py-2">
                      <label htmlFor={`comment-${moment.id}`} className="sr-only">
                        Add a comment
                      </label>
                      <input
                        ref={composer}
                        id={`comment-${moment.id}`}
                        value={draft}
                        readOnly={sending}
                        onChange={(event) => setDraft(event.target.value)}
                        placeholder="Write a comment…"
                        maxLength={2000}
                        className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2 text-base text-white placeholder:text-white/80 focus:ring-2 focus:ring-white"
                      />
                      <button
                        type="submit"
                        aria-busy={sending}
                        disabled={sending || !draft.trim()}
                        className="min-w-11 max-w-[45%] rounded-xl bg-forest-700 px-3 py-2 text-sm font-black hover:bg-forest-800 disabled:bg-white/20 disabled:text-white"
                      >
                        {sending ? "Sending…" : "Send"}
                      </button>
                    </form>
                    {commentError && (
                      <p role="alert" className="mt-2 text-sm font-bold text-white">
                        {commentError}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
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

          {toast && <Toast message={toast.message} type={toast.type} onClose={hideToast} />}
        </MemoryDialog>
      )}
    </>
  );
}
