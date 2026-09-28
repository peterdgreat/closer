"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ArrowLeft, CalendarDays, Combine, Images, Plus, Split, Trash2, Video } from "lucide-react";
import { analyzeSelectedFiles, groupImportItems, markArchiveDuplicates, type ImportGroup } from "@/lib/memory-import";
import { IMAGE_MIME_TYPES, VIDEO_MIME_TYPES } from "@/lib/media";
import { useMemoryUploadQueue, type QueueGroupInput } from "@/components/MemoryUploadQueue";
import { checkExactDuplicates } from "@/lib/upload-client";
import { hashFileSha256 } from "@/lib/content-hash";
import { occurredAtValidationMessage, validateOccurredAt } from "@/lib/age";

type ReviewGroup = ImportGroup & { caption: string };

function dateValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function timeValue(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function dateFromInputs(date: string, time: string): Date {
  return new Date(`${date}T${time}`);
}

function kindName(file: File): string {
  return VIDEO_MIME_TYPES.includes(file.type as (typeof VIDEO_MIME_TYPES)[number]) ? "video" : "photo";
}

export function MemoryInbox({
  familyId,
  childId,
  childName,
  childDateOfBirth,
  lastMemoryAt,
}: {
  familyId: string;
  childId: string;
  childName: string;
  childDateOfBirth: string;
  lastMemoryAt: string | null;
}) {
  const { enqueue, ready: queueReady } = useMemoryUploadQueue();
  const [groups, setGroups] = useState<ReviewGroup[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [unsupported, setUnsupported] = useState<{ file: File; reason: string }[]>([]);
  const [preparationErrors, setPreparationErrors] = useState<{ file: File; reason: string }[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [hashProgress, setHashProgress] = useState<{ completed: number; total: number } | null>(null);
  const [archiveCheckFailed, setArchiveCheckFailed] = useState(false);
  const [continueWithoutCheck, setContinueWithoutCheck] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const [adding, setAdding] = useState(false);
  const previewUrls = useRef(new Map<string, string>());
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const previewSignature = groups.flatMap((group) => group.items.map((item) => item.id)).join("|");
  const [, setPreviewVersion] = useState(0);

  useEffect(() => {
    const currentGroups = groupsRef.current;
    const activeIds = new Set(currentGroups.flatMap((group) => group.items.map((item) => item.id)));
    for (const [itemId, url] of previewUrls.current) {
      if (!activeIds.has(itemId)) {
        URL.revokeObjectURL(url);
        previewUrls.current.delete(itemId);
      }
    }
    for (const group of currentGroups) {
      for (const item of group.items) {
        if (IMAGE_MIME_TYPES.includes(item.file.type as (typeof IMAGE_MIME_TYPES)[number]) && !previewUrls.current.has(item.id)) {
          previewUrls.current.set(item.id, URL.createObjectURL(item.file));
        }
      }
    }
    setPreviewVersion((version) => version + 1);
  }, [previewSignature]);

  useEffect(() => () => {
    for (const url of previewUrls.current.values()) URL.revokeObjectURL(url);
    previewUrls.current.clear();
  }, []);

  async function onSelect(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) return;
    if (process.env.NODE_ENV === "development") {
      console.debug("[MemoryInbox] picker selection", files.map((file) => ({
        name: file.name,
        type: file.type,
        size: file.size,
        lastModified: file.lastModified,
      })));
    }
    setAnalyzing(true);
    setPendingFiles(files);
    setError(null);
    setPreparationErrors([]);
    setAdded(false);
    setContinueWithoutCheck(false);
    try {
      const analysis = await analyzeSelectedFiles(files, new Date(), (completed, total) => {
        setHashProgress({ completed, total });
      });
      const hashesAlreadySelected = new Set(groups.flatMap((group) => group.items.map((item) => item.contentHash)));
      for (const item of analysis.items) {
        if (hashesAlreadySelected.has(item.contentHash)) {
          item.duplicateKind = "batch";
          item.include = false;
        } else {
          hashesAlreadySelected.add(item.contentHash);
        }
      }
      setUnsupported((current) => [...current, ...analysis.unsupported]);
      setPreparationErrors((current) => [...current, ...analysis.preparationErrors]);
      const proposed = groupImportItems(analysis.items).map((group) => ({ ...group, caption: "" }));
      setGroups((current) => [...current, ...proposed]);
      await checkArchive(proposed.flatMap((group) => group.items).filter((item) => Boolean(item.contentHash)));
    } catch (selectionError) {
      setError(selectionError instanceof Error ? selectionError.message : "We couldn't prepare those files. Please choose them again.");
    } finally {
      setAnalyzing(false);
      setPendingFiles([]);
      setHashProgress(null);
    }
  }

  async function checkArchive(items: ImportGroup["items"]) {
    if (items.length === 0) return;
    try {
      const matches = await checkExactDuplicates({
        familyId,
        childId,
        hashes: items.map((item) => item.contentHash),
      });
      setGroups((current) => current.map((group) => ({
        ...group,
        items: markArchiveDuplicates(group.items, matches),
      })));
      const uncheckedExisting = groups.some((group) => group.items.some(
        (item) => !item.archiveChecked && !items.some((checked) => checked.id === item.id),
      ));
      setArchiveCheckFailed(uncheckedExisting);
      if (!uncheckedExisting) setError(null);
    } catch {
      setArchiveCheckFailed(true);
      setError("We couldn't check for previously added memories.");
    }
  }

  async function retryArchiveCheck() {
    setAnalyzing(true);
    try {
      await checkArchive(groups.flatMap((group) => group.items));
    } finally {
      setAnalyzing(false);
    }
  }

  function setIncluded(groupId: string, itemId: string, include: boolean) {
    updateGroup(groupId, (group) => ({
      ...group,
      items: group.items.map((item) => item.id === itemId ? { ...item, include } : item),
    }));
  }

  function updateGroup(groupId: string, update: (group: ReviewGroup) => ReviewGroup) {
    setGroups((current) => current.map((group) => group.id === groupId ? update(group) : group));
  }

  function removeItem(groupId: string, itemId: string) {
    setGroups((current) => current
      .map((group) => group.id === groupId ? { ...group, items: group.items.filter((item) => item.id !== itemId) } : group)
      .filter((group) => group.items.length > 0));
  }

  function splitGroup(groupId: string) {
    setGroups((current) => {
      const index = current.findIndex((group) => group.id === groupId);
      const group = current[index];
      if (!group || group.items.length < 2) return current;
      const splitAt = Math.ceil(group.items.length / 2);
      const firstItems = group.items.slice(0, splitAt);
      const secondItems = group.items.slice(splitAt);
      const next = [...current];
      next.splice(index, 1,
        { ...group, items: firstItems },
        { id: `${group.id}-split-${Date.now()}`, occurredAt: secondItems[0].occurredAt, items: secondItems, caption: "" },
      );
      return next;
    });
  }

  function combineNext(groupId: string) {
    setGroups((current) => {
      const index = current.findIndex((group) => group.id === groupId);
      const currentGroup = current[index];
      const nextGroup = current[index + 1];
      if (!currentGroup || !nextGroup || currentGroup.items.length + nextGroup.items.length > 8) return current;
      if (currentGroup.items.some((item) => kindName(item.file) === "video") || nextGroup.items.some((item) => kindName(item.file) === "video")) return current;
      if (dateValue(currentGroup.occurredAt) !== dateValue(nextGroup.occurredAt)) return current;
      const combined = { ...currentGroup, items: [...currentGroup.items, ...nextGroup.items] };
      return current.map((group, position) => position === index ? combined : group).filter((_, position) => position !== index + 1);
    });
  }

  async function addToLane() {
    const hasUnchecked = groups.some((group) => group.items.some((item) => item.include && !item.archiveChecked));
    if (!queueReady || analyzing || adding || (archiveCheckFailed || hasUnchecked) && !continueWithoutCheck) return;
    const uploadGroups = groups.map((group) => ({
      ...group,
      items: group.items.map((item) => ({ ...item })),
    }));
    if (continueWithoutCheck) {
      try {
        for (const group of uploadGroups) {
          for (const item of group.items) {
            if (!item.contentHash) item.contentHash = await hashFileSha256(item.file);
            item.preparationError = undefined;
          }
        }
        setPreparationErrors([]);
      } catch {
        setError("We still couldn't read one of the files for upload. Try selecting it again.");
        return;
      }
    }
    const queueGroups: QueueGroupInput[] = uploadGroups.filter((group) => group.items.some((item) => item.include)).map((group) => {
      const date = dateValue(group.occurredAt);
      const time = date === dateValue(new Date())
        ? timeValue(new Date())
        : date === childDateOfBirth
          ? "23:59"
          : timeValue(group.occurredAt);
      return {
        occurredAt: dateFromInputs(date, time),
        caption: group.caption.trim() || undefined,
        items: group.items.filter((item) => item.include).map((item) => ({ id: item.id, file: item.file, contentHash: item.contentHash })),
      };
    }).filter((group) => group.items.length > 0);
    if (!queueGroups.length) return;
    const invalidDate = queueGroups.find(({ occurredAt }) => !validateOccurredAt({
      occurredAt,
      childDateOfBirth,
    }).ok);
    if (invalidDate) {
      const validation = validateOccurredAt({ occurredAt: invalidDate.occurredAt, childDateOfBirth });
      setError(occurredAtValidationMessage(validation, childName) ?? "Choose a valid memory date.");
      return;
    }
    setError(null);
    setAdding(true);
    try {
      await enqueue({ familyId, childId, groups: queueGroups });
      setGroups([]);
      setUnsupported([]);
      setPreparationErrors([]);
      setAdded(true);
    } catch {
      setError("We couldn't prepare upload recovery. Your files are still selected; try again.");
    } finally {
      setAdding(false);
    }
  }

  const itemCount = groups.reduce((total, group) => total + group.items.length, 0);
  const lastMemory = lastMemoryAt
    ? new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric" }).format(new Date(lastMemoryAt))
    : null;

  return (
    <>
      <Link href="/moments/new" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-forest-800"><ArrowLeft className="h-4 w-4" />Add memory</Link>
      <div className="mt-5 border-b border-cream-300 pb-5">
        <p className="text-xs font-extrabold uppercase tracking-wider text-forest-800">Memory Inbox</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-ink-900">Catch up {childName}&apos;s Memory Lane</h1>
        <p className="mt-2 max-w-prose text-sm leading-6 text-ink-600">
          {lastMemory ? `Your last memory was ${lastMemory}. Choose recent photos and videos and we’ll organize them by when they were taken.` : "Choose photos and videos and we’ll help organize them."}
        </p>
      </div>

      {groups.length === 0 && !added && (
        <label className="mt-6 flex min-h-16 cursor-pointer items-center justify-center gap-3 rounded-xl bg-forest-700 px-5 text-base font-extrabold text-white shadow-sm hover:bg-forest-800 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-forest-700">
          <Images className="h-5 w-5" />
          {analyzing ? hashProgress ? `Checking for duplicates... ${hashProgress.completed} of ${hashProgress.total} checked` : "Looking at your selections..." : "Choose from Photos"}
          <input type="file" accept={[...IMAGE_MIME_TYPES, ...VIDEO_MIME_TYPES].join(",")} multiple className="sr-only" onChange={onSelect} disabled={analyzing} />
        </label>
      )}

      {error && <p className="mt-4 text-sm font-bold text-clay-700" role="alert">{error}</p>}
      {unsupported.length > 0 && (
        <div className="mt-4 border-l-4 border-clay-500 bg-clay-50 px-4 py-3" role="status">
          <p className="font-bold text-ink-900">{unsupported.length} {unsupported.length === 1 ? "item can" : "items can"}’t be added</p>
          <ul className="mt-1 space-y-1 text-sm text-ink-700">{unsupported.slice(0, 5).map(({ file, reason }, index) => <li key={`${file.size}-${index}`}>{kindName(file)}: {reason}</li>)}</ul>
        </div>
      )}

      {preparationErrors.length > 0 && (
        <div className="mt-4 border-l-4 border-amber-500 bg-amber-50 px-4 py-3" role="alert">
          <p className="font-bold text-ink-900">Duplicate checking could not finish for {preparationErrors.length} selected {preparationErrors.length === 1 ? "file" : "files"}.</p>
          <p className="mt-1 text-sm text-ink-700">You can continue. We&apos;ll retry the local file fingerprint before uploading and skip the archive lookup.</p>
          {!continueWithoutCheck && (
            <button type="button" onClick={() => { setContinueWithoutCheck(true); setArchiveCheckFailed(false); setError(null); }} className="mt-2 min-h-11 rounded-lg px-3 text-sm font-bold text-forest-800 hover:bg-white">Continue without duplicate checking</button>
          )}
        </div>
      )}

      {pendingFiles.length > 0 && (
        <div className="mt-6 rounded-xl border border-cream-300 bg-white px-4 py-4" role="status" aria-live="polite">
          <p className="text-sm font-extrabold text-ink-900">Preparing {pendingFiles.length} selected {pendingFiles.length === 1 ? "item" : "items"}...</p>
          <div className="mt-3 space-y-2">
            {pendingFiles.map((file, index) => (
              <div key={`${file.name}-${file.size}-${file.lastModified}-${index}`} className="flex items-center gap-3 rounded-lg bg-cream-50 px-3 py-2 text-sm">
                <Video className="h-4 w-4 shrink-0 text-forest-800" aria-hidden="true" />
                <span className="min-w-0 truncate font-semibold text-ink-800">{file.name}</span>
                <span className="shrink-0 text-xs text-ink-500">{file.type || "unknown format"}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {groups.length > 0 && (
        <>
          <div className="mt-6 flex items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold text-ink-900">Review memories</h2>
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-bold text-forest-800 hover:bg-forest-50">
              <Plus className="h-4 w-4" />Add more
              <input type="file" accept={[...IMAGE_MIME_TYPES, ...VIDEO_MIME_TYPES].join(",")} multiple className="sr-only" onChange={onSelect} disabled={analyzing} />
            </label>
          </div>
          <p className="mt-1 text-sm text-ink-600">
            {itemCount} selected · {groups.reduce((count, group) => count + group.items.filter((item) => item.include).length, 0)} new · {groups.reduce((count, group) => count + group.items.filter((item) => item.duplicateKind && !item.include).length, 0)} exact duplicates skipped
          </p>
          {analyzing && hashProgress && <p className="mt-2 text-sm font-bold text-forest-800" role="status">Checking for exact duplicates... {hashProgress.completed} of {hashProgress.total} checked</p>}
          {continueWithoutCheck && !archiveCheckFailed && <p className="mt-2 text-sm font-semibold text-clay-700" role="status">Archive duplicate checking was skipped. Previously added files may be uploaded again.</p>}
          {archiveCheckFailed && (
            <div className="mt-3 border-l-4 border-clay-500 bg-clay-50 px-4 py-3" role="alert">
              <p className="text-sm font-bold text-ink-900">We couldn&apos;t check for previously added memories.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={retryArchiveCheck} className="min-h-11 rounded-lg px-3 text-sm font-bold text-forest-800 hover:bg-white">Try again</button>
                <button type="button" onClick={() => { setArchiveCheckFailed(false); setContinueWithoutCheck(true); setError(null); }} className="min-h-11 rounded-lg px-3 text-sm font-bold text-ink-700 hover:bg-white">Continue without checking</button>
              </div>
            </div>
          )}

          <div className="mt-4 space-y-5">
            {groups.map((group, index) => (
              <section key={group.id} className="border-t border-cream-300 pt-4" aria-labelledby={`group-heading-${group.id}`}>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-[9rem] flex-1">
                    <h3 id={`group-heading-${group.id}`} className="text-xs font-extrabold uppercase tracking-wider text-forest-800">{new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric", year: "numeric" }).format(group.occurredAt)}</h3>
                    <p className="mt-1 text-xs text-ink-600">{group.items.filter((item) => item.include).length} new of {group.items.length} items · {group.items.some((item) => item.captureSource === "exif") ? "date from photo details" : "date suggested from file details"}</p>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-bold text-ink-700">
                    <CalendarDays className="h-4 w-4" />Date
                    <input type="date" value={dateValue(group.occurredAt)} max={dateValue(new Date())} onChange={(event) => {
                      if (!event.target.value) return;
                      const updated = dateFromInputs(event.target.value, timeValue(group.occurredAt));
                      if (Number.isFinite(updated.getTime())) {
                        updateGroup(group.id, (current) => ({ ...current, occurredAt: updated }));
                        setError(null);
                      }
                    }} className="min-h-11 rounded-lg border border-cream-300 bg-white px-2 text-sm" aria-label={`Memory date for group ${index + 1}`} />
                  </label>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {group.items.map((item) => (
                    <div key={item.id} className="relative aspect-square overflow-hidden rounded-lg bg-cream-100">
                      {previewUrls.current.has(item.id) ? <Image src={previewUrls.current.get(item.id)!} alt="Selected photo" fill unoptimized sizes="(max-width: 640px) 33vw, 25vw" className="object-cover" /> : <div className="flex h-full flex-col items-center justify-center gap-1 text-forest-800"><Video className="h-6 w-6" /><span className="text-xs font-bold">Video</span></div>}
                      <button type="button" onClick={() => removeItem(group.id, item.id)} aria-label={`Remove selected ${kindName(item.file)}`} className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full bg-ink-900/75 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"><Trash2 className="h-4 w-4" /></button>
                      {item.duplicateKind && <span className="absolute inset-x-1 bottom-1 rounded bg-white/95 px-2 py-1 text-center text-[10px] font-bold text-ink-900">{item.duplicateKind === "batch" ? "Duplicate in this selection" : `Already in Memory Lane · ${new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(item.existingDate!))}`}</span>}
                    </div>
                  ))}
                </div>
                {group.items.filter((item) => item.duplicateKind).map((item) => (
                  <div key={`${item.id}-duplicate-controls`} className="mt-2 flex flex-wrap items-center gap-2 border-l-2 border-cream-300 pl-3 text-sm">
                    <span className="font-semibold text-ink-700">{item.duplicateKind === "batch" ? "This file also appears in your selection." : "This exact file is already in this child’s Memory Lane."}</span>
                    {item.duplicateKind === "archive" && item.existingDate && (
                      <Link href={`/home?year=${new Date(item.existingDate).getUTCFullYear()}&month=${new Date(item.existingDate).getUTCMonth() + 1}`} className="inline-flex min-h-11 items-center font-bold text-forest-800">View existing month</Link>
                    )}
                    <button type="button" onClick={() => setIncluded(group.id, item.id, !item.include)} aria-label={item.include ? "Skip this exact duplicate" : "Add this duplicate anyway"} className="min-h-11 rounded-lg border border-cream-300 px-3 font-bold text-forest-800 hover:bg-forest-50">{item.include ? "Skip" : "Add anyway"}</button>
                    <span className="text-xs font-bold text-ink-500">{item.include ? "Will be added" : "Skipped"}</span>
                  </div>
                ))}
                <label className="mt-3 block text-xs font-bold text-ink-700">
                  Optional caption
                  <input type="text" maxLength={500} value={group.caption} onChange={(event) => updateGroup(group.id, (current) => ({ ...current, caption: event.target.value }))} placeholder="Add a little context" className="mt-1 min-h-11 w-full rounded-lg border border-cream-300 bg-white px-3 text-sm" />
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {group.items.length > 1 && <button type="button" onClick={() => splitGroup(group.id)} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-bold text-ink-700 hover:bg-cream-100"><Split className="h-4 w-4" />Split group</button>}
                  {groups[index + 1] && <button type="button" onClick={() => combineNext(group.id)} disabled={group.items.length + groups[index + 1].items.length > 8 || group.items.some((item) => kindName(item.file) === "video") || groups[index + 1].items.some((item) => kindName(item.file) === "video") || dateValue(group.occurredAt) !== dateValue(groups[index + 1].occurredAt)} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-bold text-ink-700 hover:bg-cream-100 disabled:opacity-40"><Combine className="h-4 w-4" />Combine with next</button>}
                </div>
              </section>
            ))}
          </div>

          <button type="button" onClick={() => void addToLane()} disabled={!queueReady || analyzing || adding || ((archiveCheckFailed || groups.some((group) => group.items.some((item) => item.include && !item.archiveChecked))) && !continueWithoutCheck) || groups.every((group) => group.items.every((item) => !item.include))} className="mt-6 flex min-h-14 w-full items-center justify-center rounded-xl bg-forest-700 px-5 text-base font-extrabold text-white shadow-sm hover:bg-forest-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-700 disabled:cursor-not-allowed disabled:opacity-50">{adding ? "Saving upload recovery..." : analyzing ? "Checking selected files..." : !queueReady ? "Restoring unfinished uploads..." : `Add ${groups.reduce((count, group) => count + group.items.filter((item) => item.include).length, 0)} new items to Memory Lane`}</button>
          <p className="mt-3 text-center text-xs leading-5 text-ink-500">Uploads continue while you use Closer. Keep the app open until they finish; closing it may interrupt them.</p>
        </>
      )}

      {added && <div className="mt-6 border-l-4 border-forest-700 bg-forest-50 px-4 py-4" role="status"><p className="font-bold text-ink-900">Adding your memories to {childName}&apos;s Memory Lane.</p><Link href="/home" className="mt-2 inline-flex min-h-11 items-center font-bold text-forest-800">View Memory Lane</Link></div>}
    </>
  );
}