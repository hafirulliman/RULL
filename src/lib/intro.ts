/**
 * Opening animation, once per app start. The iPhone shows a still startup
 * image (RULL tile, centred); the page starts with the same tile in the same
 * place (index.html, #rull-intro), so there is no jump. When the first real
 * screen is on the page (the app shell or a sign-in form) the tile shrinks and
 * fades, the backdrop fades, and the screen rises in (styles: .rull-intro).
 * Nothing waits for the animation: data keeps loading underneath.
 */
const MAX_WAIT_MS = 4000;

export function playIntro(): void {
  const overlay = document.getElementById("rull-intro");
  if (!overlay) return;
  const html = document.documentElement;
  const started = performance.now();

  const ready = () => !!document.querySelector("#root main, #root form");
  const go = () => {
    html.classList.add("rull-intro");
    overlay.classList.add("rull-intro-out");
    overlay.setAttribute("aria-hidden", "true");
    overlay.removeAttribute("role");
    window.setTimeout(() => overlay.remove(), 700);
    window.setTimeout(() => html.classList.remove("rull-intro"), 1400);
  };
  const wait = () => {
    if (ready() || performance.now() - started > MAX_WAIT_MS) requestAnimationFrame(go);
    else requestAnimationFrame(wait);
  };
  requestAnimationFrame(wait);
}
