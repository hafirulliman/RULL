import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWithTimeout, REQUEST_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from "../src/lib/fetchWithTimeout";

// A fetch that never answers unless it is aborted (a stalled mobile request).
function stalledFetch() {
  return vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason))),
  );
}

describe("fetchWithTimeout", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("fails a stalled data request after the limit instead of hanging", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", stalledFetch());
    const req = fetchWithTimeout("https://x.supabase.co/rest/v1/categories");
    const done = expect(req).rejects.toMatchObject({ name: "TimeoutError" });
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    await done;
  });

  it("gives file uploads longer", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", stalledFetch());
    let settled = false;
    const req = fetchWithTimeout("https://x.supabase.co/storage/v1/object/receipts/a.jpg").catch((e) => {
      settled = true;
      return e;
    });
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1000);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(UPLOAD_TIMEOUT_MS);
    expect((await req).name).toBe("TimeoutError");
  });

  it("still honours the caller's own cancel", async () => {
    vi.stubGlobal("fetch", stalledFetch());
    const ctrl = new AbortController();
    const req = fetchWithTimeout("https://x.supabase.co/rest/v1/accounts", { signal: ctrl.signal });
    ctrl.abort(new DOMException("cancelled", "AbortError"));
    await expect(req).rejects.toMatchObject({ name: "AbortError" });
  });

  it("returns the response when the server answers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("ok")));
    expect(await (await fetchWithTimeout("https://x.supabase.co/rest/v1/accounts")).text()).toBe("ok");
  });
});
