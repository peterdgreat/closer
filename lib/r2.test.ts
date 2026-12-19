import { afterEach, expect, it, vi } from "vitest";
import { createViewSigner } from "./r2";
import { SIGNED_VIEW_TTL_SECONDS } from "./media";

afterEach(() => vi.unstubAllEnvs());

it("lazily shares a signing client within a batch and isolates the next request", async () => {
  vi.stubEnv("R2_ENDPOINT", "");
  const sign = createViewSigner();
  vi.stubEnv("R2_ENDPOINT", "https://first.invalid");
  vi.stubEnv("R2_BUCKET_NAME", "synthetic");
  vi.stubEnv("R2_ACCESS_KEY_ID", "test-only");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "test-only");
  const first = new URL(await sign("one.jpg"));
  vi.stubEnv("R2_ENDPOINT", "https://next.invalid");
  const second = new URL(await sign("two.jpg"));
  const next = new URL(await createViewSigner()("three.jpg"));
  expect(first.host).toBe("first.invalid");
  expect(second.host).toBe(first.host);
  expect(second.pathname).toBe("/synthetic/two.jpg");
  expect(next.host).toBe("next.invalid");
  for (const url of [first, second, next]) {
    expect(url.searchParams.get("X-Amz-Expires")).toBe(String(SIGNED_VIEW_TTL_SECONDS));
    expect(url.searchParams.get("X-Amz-Signature")).toBeTruthy();
  }
});
