"use client";

import { useState } from "react";
import { selectFamily } from "@/app/select-family";
import { useMemoryUploadQueue } from "./MemoryUploadQueue";

export function FamilyPicker({ choices, current }: {
  choices: { family: string; child: string; label: string }[];
  current: string;
}) {
  const [choice, setChoice] = useState(current);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const { jobs } = useMemoryUploadQueue();
  const uploading = jobs.some(job => ["preparing","queued","uploading"].includes(job.status));
  return <form className="my-5 space-y-3" onSubmit={async event => {
    event.preventDefault();
    if (busy || uploading) return;
    setBusy(true);
    const selected = choices.find(item => item.child === choice);
    if (selected && await selectFamily(selected.family, selected.child).catch(() => false)) {
      window.location.replace("/home");
    } else {
      setBusy(false);
      setError(true);
    }
  }}>
    <label className="label" htmlFor="family-picker">Family and child</label>
    <select id="family-picker" className="field" value={choice} onChange={event => setChoice(event.target.value)}>
      {choices.map(item => <option key={item.child} value={item.child}>{item.label}</option>)}
    </select>
    <button className="btn-primary" disabled={busy || uploading || choice === current}>Open Memory Lane</button>
    {uploading && <p role="status">Wait for uploads to finish before switching.</p>}
    {error && <p role="alert">Could not open this family. Refresh and try again.</p>}
  </form>;
}
