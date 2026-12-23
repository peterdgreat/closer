// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api-client";
import { MomentCard } from "./MomentCard";
import type { TimelineMoment } from "./Timeline";
import { fetchViewUrls } from "@/lib/upload-client";

const { insertComment, saveComment, lookup } = vi.hoisted(() => ({
  insertComment: vi.fn(), saveComment: vi.fn(), lookup: vi.fn(),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ from: () => ({ insert: insertComment, select: lookup }) }),
}));
vi.mock("@/lib/upload-client", () => ({ fetchViewUrls: vi.fn() }));

const photos = ["one", "two", "three"].map((id) => ({
  id,
  object_key: id,
  kind: "image" as const,
  mime_type: "image/jpeg",
  placeholder_data_url: null,
}));
const moment: TimelineMoment = {
  id: "memory",
  family_id: "family",
  child_id: "child",
  child_name: "Sample",
  child_date_of_birth: "2025-01-01",
  caption: null,
  created_at: "2026-01-01T14:00:00Z",
  occurred_at: "2026-01-01T14:00:00Z",
  updated_at: null,
  creator_id: "parent",
  creator_name: "Parent",
  media: photos,
  reactions: [],
  comments: [],
};
function tile(index: number, media = photos) {
  return (
    <MomentCard
      moment={{ ...moment, media }}
      tileMedia={photos[index]}
      memoryNumber={1}
      urls={{}}
      isParent={false}
      currentUserId="viewer"
      canEdit={false}
      onUpdated={vi.fn()}
      onDeleted={vi.fn()}
    />
  );
}

beforeEach(() => {
  // jsdom lacks the native top layer. Chrome covers dialog focus and Escape.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.mocked(fetchViewUrls).mockImplementation(async (_, keys) =>
    Object.fromEntries(keys.map((key) => [key, "/fixture/" + key])),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each([0, 1, 2])("opens the actual photo at position %i", async (index) => {
  const user = userEvent.setup();
  render(tile(index));
  const trigger = screen.getByRole("button");
  await user.click(trigger);
  expect((await screen.findByRole("img")).getAttribute("src")).toBe("/fixture/" + photos[index].id);
});

it("supports keyboard entry and navigation without fetching new links for each item", async () => {
  const user = userEvent.setup();
  render(tile(1));
  const trigger = screen.getByRole("button", { name: /^Open photo 2 of 3,/ });
  await user.tab();
  await user.keyboard("{Enter}");
  await screen.findByRole("img", { name: "Family photo 2 of 3" });
  await user.keyboard("{ArrowRight}{ArrowRight}");
  expect(screen.getByRole("img").getAttribute("src")).toBe("/fixture/three");
  await user.click(screen.getByRole("button", { name: "Previous" }));
  await user.keyboard("{ArrowLeft}{ArrowLeft}");
  expect(screen.getByRole("img").getAttribute("src")).toBe("/fixture/one");
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByRole("img").getAttribute("src")).toBe("/fixture/two");
  expect(fetchViewUrls).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole("button", { name: "Close viewer" }));
  expect(document.activeElement).toBe(trigger);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("keeps the selected ID after reordering and never substitutes a removed item", async () => {
  const user = userEvent.setup();
  const { rerender } = render(tile(0));
  await user.click(screen.getByRole("button"));
  await user.click(await screen.findByRole("button", { name: "Go to media 3" }));
  rerender(tile(0, [photos[2], photos[0], photos[1]]));
  expect((await screen.findByRole("img", { name: "Family photo 1 of 3" })).getAttribute("src")).toBe("/fixture/three");
  rerender(tile(0, photos.slice(0, 2)));
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("no longer available");
  await user.click(screen.getByRole("button", { name: "Close" }));
  expect(document.activeElement).toBe(screen.getByRole("button"));
});

it("retries the selected item after signing failure and restores the page scroll lock", async () => {
  const user = userEvent.setup();
  vi.mocked(fetchViewUrls).mockRejectedValueOnce(new Error("not allowed"));
  document.body.style.overflow = "auto";
  render(tile(2));
  const trigger = screen.getByRole("button");
  await user.click(trigger);
  await user.click(await screen.findByRole("button", { name: "Try again" }));
  expect((await screen.findByRole("img")).getAttribute("src")).toBe("/fixture/three");
  expect(document.body.style.overflow).toBe("hidden");
  await user.click(screen.getByRole("button", { name: "Close memory" }));
  expect(document.body.style.overflow).toBe("auto");
  expect(document.activeElement).toBe(trigger);
});

it("identifies videos and disambiguates memories recorded in the same minute", () => {
  const video = { ...photos[0], kind: "video" as const, mime_type: "video/mp4" };
  render(
    <>
      {[1, 2].map((number) => (
        <MomentCard
          key={number}
          moment={{ ...moment, media: [video] }}
          tileMedia={video}
          memoryNumber={number}
          urls={{}}
          isParent={false}
          currentUserId="viewer"
          canEdit={false}
          onUpdated={vi.fn()}
          onDeleted={vi.fn()}
        />
      ))}
    </>,
  );
  expect(screen.getAllByRole("button", { name: /^Play video,/ })).toHaveLength(2);
  expect(screen.getByRole("button", { name: /memory 2$/ })).toBeDefined();
});

it("dismisses the nested confirmation first and restores both focus targets", async () => {
  const user = userEvent.setup();
  render(
    <MomentCard
      moment={moment}
      tileMedia={photos[0]}
      memoryNumber={1}
      urls={{}}
      isParent
      currentUserId="parent"
      canEdit
      onUpdated={vi.fn()}
      onDeleted={vi.fn()}
    />,
  );
  const trigger = screen.getByRole("button");
  await user.click(trigger);
  const remove = await screen.findByRole("button", { name: "Delete memory" });
  await user.click(remove);
  const viewer = screen.getByRole("dialog", { name: "Family memory" });
  expect(screen.getByRole("button", { name: "Cancel" })).toBe(document.activeElement);
  fireEvent(viewer, new Event("cancel", { cancelable: true }));
  expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  expect(document.activeElement).toBe(remove);
  fireEvent(viewer, new Event("cancel", { cancelable: true }));
  expect(document.activeElement).toBe(trigger);
});

it("does not navigate photos while moving the caret in a comment", async () => {
  const user = userEvent.setup();
  render(tile(1));
  await user.click(screen.getByRole("button"));
  await user.click(await screen.findByRole("button", { name: "Comments" }));
  await user.type(screen.getByRole("textbox"), "Sample{ArrowLeft}");
  expect(screen.getByRole("img").getAttribute("src")).toBe("/fixture/two");
});

it("disables a pending send and retains the draft after failure", async () => {
  const user = userEvent.setup();
  let reject!: (reason: Error) => void;
  insertComment.mockReturnValue({ select: () => ({ single: saveComment }) });
  saveComment.mockReturnValueOnce(
    new Promise((_, fail) => {
      reject = fail;
    }),
  );
  render(tile(1));
  await user.click(screen.getByRole("button"));
  await user.click(await screen.findByRole("button", { name: "Comments" }));
  const input = screen.getByRole("textbox") as HTMLInputElement;
  await user.type(input, "Hello");
  await user.dblClick(screen.getByRole("button", { name: "Send" }));
  expect(insertComment).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Sending…" }).hasAttribute("disabled")).toBe(true);
  reject(new Error("private details"));
  expect((await screen.findByRole("alert")).textContent).not.toContain("private details");
  expect(input.value).toBe("Hello");
  saveComment.mockResolvedValueOnce({ data: { id: "comment", user_id: "viewer", body: "Hello" } });
  await user.click(screen.getByRole("button", { name: "Send" }));
  expect(insertComment.mock.calls[1][0].id).toBe(insertComment.mock.calls[0][0].id);
  expect(input.value).toBe("");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("Hello")).toBeDefined();
});

it.each([401, 403])("closes the viewer on a confirmed %i during playback retry", async (status) => {
  const user = userEvent.setup();
  render(tile(1));
  const trigger = screen.getByRole("button");
  await user.click(trigger);
  fireEvent.error(await screen.findByRole("img"));
  vi.mocked(fetchViewUrls).mockRejectedValueOnce(new ApiError("Denied", status));
  await user.click(await screen.findByText("Try again"));
  expect(fetchViewUrls).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it("reconciles a committed comment when the first response was lost", async () => {
  const user = userEvent.setup();
  insertComment.mockReturnValue({ select: () => ({ single: saveComment }) });
  saveComment.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ error: { code: "23505" } });
  render(tile(0));
  await user.click(screen.getByRole("button"));
  await user.click(await screen.findByText("Comments"));
  const field = screen.getByRole("textbox");
  expect(document.activeElement).toBe(field);
  await user.type(field, "First steps");
  await user.click(screen.getByText("Send"));
  await screen.findByRole("alert");
  const row = insertComment.mock.calls[0][0];
  const eq = vi.fn().mockReturnThis();
  lookup.mockReturnValue({ eq, single: async () => ({ data: row }) });
  await user.click(screen.getByText("Send"));
  expect(insertComment.mock.calls[1][0]).toEqual(row);
  expect(eq.mock.calls).toEqual([
    ["id", row.id], ["moment_id", "memory"], ["family_id", "family"], ["user_id", "viewer"],
  ]);
  expect(screen.getAllByText("First steps")).toHaveLength(1);
  expect(screen.queryByRole("alert")).toBeNull();
});
