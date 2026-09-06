"use client";

import { FormEvent, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { REACTION_EMOJIS, type ReactionEmoji } from "@/lib/database.types";
import type { TimelineMoment } from "@/components/Timeline";

function formatWhen(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function MomentCard({
  moment,
  urls,
  isParent,
  currentUserId,
}: {
  moment: TimelineMoment;
  urls: Record<string, string>;
  isParent: boolean;
  currentUserId: string;
}) {
  const [reactions, setReactions] = useState(moment.reactions);
  const [comments, setComments] = useState(moment.comments);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const counts = useMemo(() => {
    const next: Record<ReactionEmoji, number> = { "❤️": 0, "😍": 0, "😂": 0, "🥹": 0 };
    for (const reaction of reactions) next[reaction.emoji] += 1;
    return next;
  }, [reactions]);

  const mine = reactions.find((reaction) => reaction.user_id === currentUserId)?.emoji ?? null;

  async function setReaction(emoji: ReactionEmoji) {
    const supabase = createClient();
    const nextEmoji = mine === emoji ? null : emoji;
    if (!nextEmoji) {
      const { error: deleteError } = await supabase
        .from("reactions")
        .delete()
        .eq("moment_id", moment.id)
        .eq("user_id", currentUserId);
      if (deleteError) {
        setError(deleteError.message);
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
      setError(upsertError.message);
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
      setError(insertError?.message ?? "Could not add comment");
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
    const { error: deleteError } = await supabase.from("comments").delete().eq("id", id);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    setComments((current) => current.filter((comment) => comment.id !== id));
  }

  return (
    <article className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-cream-200">
      <div className="space-y-3 p-4">
        {moment.media.map((item) => {
          const src = urls[item.object_key];
          if (!src) {
            return (
              <div key={item.id} className="h-48 rounded-2xl bg-cream-100" aria-hidden />
            );
          }
          if (item.kind === "video") {
            return (
              <video
                key={item.id}
                src={src}
                controls
                playsInline
                className="w-full rounded-2xl bg-black"
                aria-label="Family video"
              />
            );
          }
          return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={item.id}
              src={src}
              alt={moment.caption ? moment.caption : "Family photo"}
              className="w-full rounded-2xl object-cover"
            />
          );
        })}
        {moment.caption ? <p className="text-xl leading-relaxed text-ink-900">{moment.caption}</p> : null}
        <p className="text-base text-ink-700">
          {moment.creator_name} · {formatWhen(moment.created_at)}
        </p>
      </div>

      <div className="grid grid-cols-4 gap-2 px-3 pb-3" role="group" aria-label="Reactions">
        {REACTION_EMOJIS.map((emoji) => {
          const selected = mine === emoji;
          return (
            <button
              key={emoji}
              type="button"
              className={`min-h-tap rounded-2xl text-2xl ${selected ? "bg-cream-200 ring-2 ring-forest-700" : "bg-cream-50"}`}
              aria-pressed={selected}
              aria-label={`React with ${emoji}${counts[emoji] ? `, ${counts[emoji]}` : ""}`}
              onClick={() => void setReaction(emoji)}
            >
              <span aria-hidden>{emoji}</span>
              {counts[emoji] ? <span className="ml-1 text-sm font-bold text-ink-700">{counts[emoji]}</span> : null}
            </button>
          );
        })}
      </div>

      <div className="border-t border-cream-200 px-4 py-3">
        <h3 className="text-base font-bold text-ink-900">Comments</h3>
        <ul className="mt-3 space-y-3">
          {comments.map((comment) => (
            <li key={comment.id} className="text-lg text-ink-900">
              <span className="font-bold">{comment.author_name}</span> {comment.body}
              {isParent || comment.user_id === currentUserId ? (
                <button
                  type="button"
                  className="ml-2 text-base font-semibold text-clay-600"
                  onClick={() => void removeComment(comment.id)}
                >
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        <form onSubmit={addComment} className="mt-3 flex gap-2">
          <label htmlFor={`comment-${moment.id}`} className="sr-only">
            Add a comment
          </label>
          <input
            id={`comment-${moment.id}`}
            className="field"
            maxLength={2000}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Write a comment"
          />
          <button type="submit" className="btn-primary px-4">
            Send
          </button>
        </form>
        {error ? (
          <p className="mt-2 text-base text-clay-600" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </article>
  );
}
