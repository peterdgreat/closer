"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { uploadFilesToR2 } from "@/lib/upload-client";
import { Toast, useToast } from "@/components/ui/Toast";

export function OnboardingForm() {
  const router = useRouter();
  const { toast, showToast, hideToast } = useToast();
  const [name, setName] = useState("");
  const [dob, setDob] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const supabase = createClient();

    const { data, error: createError } = await supabase.rpc("create_family_with_child", {
      p_family_name: `${name.trim()}'s family`,
      p_child_name: name.trim(),
      p_date_of_birth: dob,
    });

    if (createError) {
      setPending(false);
      setError(createError.message);
      showToast(createError.message, "error");
      return;
    }

    const created = Array.isArray(data) ? data[0] : data;
    if (!created) {
      setPending(false);
      setError("Could not create family");
      showToast("Could not create family", "error");
      return;
    }

    if (photo) {
      try {
        const [uploaded] = await uploadFilesToR2({
          familyId: created.family_id,
          files: [{ file: photo, kind: "child_avatar" }],
        });
        const { error: updateError } = await supabase
          .from("children")
          .update({ profile_image_key: uploaded.objectKey })
          .eq("id", created.child_id);
        if (updateError) throw updateError;
      } catch (uploadError) {
        setPending(false);
        setError(uploadError instanceof Error ? uploadError.message : "Photo upload failed");
        showToast(uploadError instanceof Error ? uploadError.message : "Photo upload failed", "error");
        return;
      }
    }

    showToast(`Welcome to ${name.trim()}'s family space!`);
    router.replace("/home");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-5">
      <div>
        <label htmlFor="child-name" className="label">
          Child&apos;s name
        </label>
        <input
          id="child-name"
          className="field"
          required
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="off"
        />
      </div>
      <div>
        <label htmlFor="dob" className="label">
          Date of birth
        </label>
        <input
          id="dob"
          type="date"
          className="field"
          required
          value={dob}
          onChange={(event) => setDob(event.target.value)}
        />
      </div>
      <div>
        <label htmlFor="photo" className="label">
          Profile photo (optional)
        </label>
        <input
          id="photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="field file:mr-3 file:rounded-xl file:border-0 file:bg-cream-200 file:px-3 file:py-2 file:font-semibold"
          onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
        />
      </div>
      <button type="submit" className="btn-primary w-full" disabled={pending}>
        {pending ? "Creating…" : "Create private family"}
      </button>
      {error ? (
        <p className="text-lg text-clay-600" role="alert">
          {error}
        </p>
      ) : null}

      {toast && (
        <Toast 
          message={toast.message} 
          type={toast.type} 
          onClose={hideToast} 
        />
      )}
    </form>
  );
}
