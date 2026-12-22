import { describe, expect, it } from "vitest";
import { disablePinchZoom } from "@/lib/noZoom";

/** Minimal document stand-in that records listeners. */
function fakeDoc() {
  const listeners: Record<string, { fn: (e: unknown) => void; opts: unknown }> = {};
  return {
    listeners,
    addEventListener: (t: string, fn: (e: unknown) => void, opts: unknown) => (listeners[t] = { fn, opts }),
  };
}
const ev = (touches = 0) => {
  const e = { touches: { length: touches }, prevented: false, preventDefault() { e.prevented = true; } };
  return e;
};

describe("disablePinchZoom", () => {
  const d = fakeDoc();
  disablePinchZoom(d as unknown as Document);

  it("blocks Safari pinch gestures", () => {
    for (const t of ["gesturestart", "gesturechange", "gestureend"]) {
      const e = ev();
      d.listeners[t]!.fn(e);
      expect(e.prevented).toBe(true);
      expect(d.listeners[t]!.opts).toEqual({ passive: false });
    }
  });
  it("blocks two-finger moves but not one-finger scrolling", () => {
    const two = ev(2);
    const one = ev(1);
    d.listeners.touchmove!.fn(two);
    d.listeners.touchmove!.fn(one);
    expect(two.prevented).toBe(true);
    expect(one.prevented).toBe(false);
  });
});
