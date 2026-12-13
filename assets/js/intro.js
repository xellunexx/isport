/* One-cycle Kinetic concept intro. Runs in <head> to prevent page flash. */
(() => {
  const params = new URLSearchParams(location.search);
  const concept = params.get("concept");
  if (concept !== "kinetic" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const key = "ic-kinetic-intro-v4";
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "shown");
  } catch (_) {}

  const root = document.documentElement;
  root.classList.add("ic-preloading");
  const mount = () => {
    const overlay = document.createElement("div");
    overlay.className = "ic-intro";
    overlay.setAttribute("aria-hidden", "true");
    const image = document.createElement("img");
    image.alt = "";
    // A unique URL starts the SVG timeline at zero for one uninterrupted cycle.
    image.src = `/img/infraconcept-loader.svg?play=${Date.now()}`;
    overlay.appendChild(image);
    document.body.prepend(overlay);

    let started = false;
    const finish = () => {
      overlay.classList.add("is-leaving");
      setTimeout(() => {
        overlay.remove();
        root.classList.remove("ic-preloading");
      }, 420);
    };
    const playOneCycle = () => {
      if (started) return;
      started = true;
      setTimeout(finish, 3780);
    };
    image.addEventListener("load", playOneCycle, { once: true });
    image.addEventListener("error", finish, { once: true });
    if (image.complete && image.naturalWidth) playOneCycle();
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
})();
