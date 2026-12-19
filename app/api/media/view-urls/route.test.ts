import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";
import { headObject, ensureImageVariant, createViewSigner } from "@/lib/r2";

const signViewUrl = vi.hoisted(() => vi.fn(async () => "signed"));
const client = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(),
  auth: { getUser: async () => ({ data: { user: { id: "me" } } }) } }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => client }));
vi.mock("@/lib/r2", () => ({
  headObject: vi.fn(), ensureImageVariant: vi.fn(async () => true),
  createViewSigner: vi.fn(() => signViewUrl),
}));

const familyId = "10000000-0000-4000-8000-000000000001";
const root = "families/" + familyId;
const photo = root + "/moments/a.jpg";
const movie = root + "/videos/b.mp4";
const child = root + "/children/c.jpg";
const avatar = "users/me/avatars/d.jpg";
function request(objectKeys: string[], purpose = "original") {
  return POST(new Request("https://example.invalid", {
    method: "POST", body: JSON.stringify({ familyId, purpose, objectKeys }),
  }));
}

function setup(keys: string[], error = false) {
  const media = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    in: vi.fn().mockResolvedValue({ data: keys.map(object_key => ({ object_key })), error }),
  };
  client.from.mockImplementation(table => {
    if (table === "media") return media;
    const data = table === "children"
      ? [child, photo].map(profile_image_key => ({ profile_image_key }))
      : [{ avatar_object_key: avatar }];
    return { select: () => ({ eq: () => ({ data }) }) };
  });
  return media;
}

beforeEach(() => {
  vi.clearAllMocks();
  client.rpc.mockResolvedValue({ data: true });
});

it.each([[photo,"original"],[photo,"thumbnail"],[photo,"display"],[movie,"thumbnail"],[movie,"original"]])(
  "denies a missing or deleted %s for %s before storage access", async (key,purpose) => {
    const media = setup([]);
    expect((await request([key],purpose)).status).toBe(403);
    expect(media.select).toHaveBeenCalledWith("object_key, moments!inner(id)");
    expect(media.eq).toHaveBeenCalledWith("moments.family_id",familyId);
    expect(media.is).toHaveBeenCalledWith("moments.deleted_at",null);
    expect(signViewUrl).not.toHaveBeenCalled();
    expect(headObject).not.toHaveBeenCalled();
    expect(ensureImageVariant).not.toHaveBeenCalled();
  });

it("rejects the whole batch when only one memory is live", async () => {
  setup([movie]);
  expect((await request([movie,photo])).status).toBe(403);
  expect(signViewUrl).not.toHaveBeenCalled();
});

it("does not sign partial query results on database errors", async () => {
  setup([photo],true);
  expect((await request([photo])).status).toBe(503);
  expect(signViewUrl).not.toHaveBeenCalled();
});

it("rejects removed members before reading media", async () => {
  client.rpc.mockResolvedValue({ data: false });
  expect((await request([movie])).status).toBe(403);
  expect(client.from).not.toHaveBeenCalled();
  expect(signViewUrl).not.toHaveBeenCalled();
});

it("keeps live photos, videos and avatars available without response caching", async () => {
  setup([movie,photo]);
  const res = await request([photo,movie,child,avatar]);
  expect(res.status).toBe(200);
  expect(res.headers.get("Cache-Control")).toContain("no-store");
  for (const key of [movie,photo,child,avatar]) expect(signViewUrl).toHaveBeenCalledWith(key);
});

it("signs a poster only through its live video", async () => {
  setup([movie]);
  expect((await request([movie],"thumbnail")).status).toBe(200);
  expect(signViewUrl).toHaveBeenCalledWith(root + "/videos/b-poster.jpg");
});

it("uses one signer per request across authorized media and avatars", async () => {
  setup([photo, movie]);
  expect((await request([photo, movie, avatar])).status).toBe(200);
  expect(createViewSigner).toHaveBeenCalledTimes(1);
  expect(signViewUrl).toHaveBeenCalledTimes(3);
  expect((await request([movie])).status).toBe(200);
  expect(createViewSigner).toHaveBeenCalledTimes(2);
});
