/**
 * Opening animation, once per app start. The iPhone shows a still startup
 * image (RULL tile, centred); the page starts with the same tile in the same
 * place (index.html, #rull-intro), so there is no jump.
 *
 * When the first screen is ready:
 * - on a phone, the tile turns into the orange + button and slides down into
 *   its place in the bottom bar, while the backdrop fades and the screen rises
 *   in (styles: .rull-intro);
 * - elsewhere (computer, sign-in page) the tile eases back and fades.
 * Nothing waits for the animation: data keeps loading underneath.
 */
const MAX_WAIT_MS = 4000;
const EASE = "cubic-bezier(0.32, 0.72, 0.2, 1)";

export function playIntro(): void {
  const overlay = document.getElementById("rull-intro");
  if (!overlay) return;
  const html = document.documentElement;
  const started = performance.now();

  const ready = () => !!document.querySelector("#root main, #root form");

  const finish = () => {
    overlay.remove();
    window.setTimeout(() => html.classList.remove("rull-intro"), 800);
  };

  const fadeOut = () => {
    html.classList.add("rull-intro");
    overlay.classList.add("rull-intro-out");
    window.setTimeout(finish, 700);
  };

  const flyToButton = (target: HTMLElement) => {
    const logo = overlay.querySelector("img");
    if (!logo) return fadeOut();
    const from = logo.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const style = getComputedStyle(target);
    const scale = to.width / from.width;

    // A copy of the tile that can change colour and shape on its way down.
    const flyer = document.createElement("div");
    flyer.setAttribute("aria-hidden", "true");
    Object.assign(flyer.style, {
      position: "fixed",
      left: `${from.left}px`,
      top: `${from.top}px`,
      width: `${from.width}px`,
      height: `${from.height}px`,
      zIndex: "101",
      borderRadius: "22%",
      background: "#ffffff",
      boxShadow: "0 12px 32px -8px rgb(16 16 20 / 0.18)",
      display: "grid",
      placeItems: "center",
      transformOrigin: "top left",
      willChange: "transform",
    });
    const img = logo.cloneNode() as HTMLImageElement;
    Object.assign(img.style, { position: "absolute", inset: "0", width: "100%", height: "100%", borderRadius: "22%", boxShadow: "none", animation: "none" });
    const plus = target.querySelector("svg")?.cloneNode(true) as SVGElement | undefined;
    if (plus) {
      Object.assign(plus.style, { width: `${24 / scale}px`, height: `${24 / scale}px`, color: style.color, opacity: "0", position: "relative" });
      plus.setAttribute("stroke-width", "2.4");
    }
    flyer.append(img);
    if (plus) flyer.append(plus);
    document.body.append(flyer);
    logo.style.visibility = "hidden";
    target.style.visibility = "hidden";

    html.classList.add("rull-intro");
    overlay.classList.add("rull-intro-out", "rull-intro-fly");

    const radius = parseFloat(style.borderTopLeftRadius) / scale;
    const move = flyer.animate(
      [
        { transform: "none", borderRadius: `${from.width * 0.22}px`, background: "#ffffff", offset: 0 },
        { transform: "scale(1.04)", background: style.backgroundColor, offset: 0.28 },
        {
          transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${scale})`,
          borderRadius: `${radius}px`,
          background: style.backgroundColor,
          boxShadow: `0 ${6 / scale}px ${16 / scale}px -${4 / scale}px ${style.backgroundColor}80`,
          offset: 1,
        },
      ],
      { duration: 760, easing: EASE, fill: "forwards" },
    );
    img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, delay: 40, easing: "ease-out", fill: "forwards" });
    plus?.animate([{ opacity: 0, transform: "scale(0.6) rotate(-90deg)" }, { opacity: 1, transform: "none" }], { duration: 320, delay: 140, easing: EASE, fill: "forwards" });

    move.onfinish = () => {
      target.style.visibility = "";
      target.animate([{ transform: "translateY(-4px) scale(1.1)" }, { transform: "translateY(-4px) scale(1)" }], { duration: 220, easing: "cubic-bezier(0.3, 1.6, 0.5, 1)" });
      flyer.remove();
      finish();
    };
  };

  const go = () => {
    overlay.setAttribute("aria-hidden", "true");
    overlay.removeAttribute("role");
    const target = document.querySelector<HTMLElement>("[data-intro-target]");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced && target && target.getBoundingClientRect().width > 0) flyToButton(target);
    else fadeOut();
  };

  const wait = () => {
    if (ready() || performance.now() - started > MAX_WAIT_MS) requestAnimationFrame(go);
    else requestAnimationFrame(wait);
  };
  requestAnimationFrame(wait);
}
