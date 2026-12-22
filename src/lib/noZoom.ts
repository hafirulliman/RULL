/**
 * Turns off pinch-to-zoom and double-tap zoom, so RULL behaves like a native
 * app on iPhone. (Requested by the owner.) Together with `touch-action:
 * pan-x pan-y` on <html> (styles/index.css), which covers double-tap and
 * pinch in other browsers.
 *
 * iOS Safari ignores `user-scalable=no` in the viewport tag, so pinches are
 * stopped here: Safari's own gesture events, and any touch move with two or
 * more fingers. One-finger scrolling and taps are untouched. Desktop browser
 * zoom (Ctrl/⌘ +) and the iOS accessibility Zoom feature keep working.
 */
export function disablePinchZoom(doc: Document = document): void {
  const stop = (e: Event) => e.preventDefault();
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
    doc.addEventListener(type, stop, { passive: false });
  }
  doc.addEventListener(
    "touchmove",
    (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    },
    { passive: false },
  );
}
