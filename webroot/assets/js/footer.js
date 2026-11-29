/* footer.js — shared corporate footer across all 7 app pages.
   Extracted from retired catmenu.js (the fullscreen chooser is gone;
   Каталог now navigates to catalog.html directly — see CHANGELOG 2026-11-01). */
window.IC_FOOTER = (function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const BG = {
    cat_play: "Игра", cat_sport: "Спорт", cat_park: "Парк", cat_flooring: "Настилки",
    all_products: "Всички продукти",
    about_d: "Пространства за игра, спорт и отдих — проектиране, доставка и сертифициран монтаж от идея до ключ, от 2008 г.",
  };
  const T = k => { try { if (window.ICT) return ICT(k); } catch (e) {} return BG[k] || k; };

  function renderFooter() {
    const host = document.querySelector("footer.foot, footer.pg-foot");
    if (!host) return;
    host.classList.add("ic-corp-foot");
    const isHome = !!document.getElementById("hero");
    const navHref = h => isHome ? h : "index.html" + h;
    const isBg = !window.IC || IC.state.lang === "bg";
    const pitch = isBg
      ? BG.about_d
      : T("about_d");
    host.innerHTML = `
      <div class="foot-in">
        <div class="foot-grid">
          <div class="foot-col foot-brand">
            <a class="logo foot-logo" href="${isHome ? "#top" : "index.html"}" aria-label="Infraconcept">
              <img class="logo-img" src="img/logo-infraconcept.png" alt="Инфра Концепт ООД">
            </a>
            <p class="foot-pitch">${esc(pitch)}</p>
            <div class="foot-certs">
              <span>ISO 9001</span><span>ISO 14001</span><span>ISO 45001</span><span>EN 1176 / 1177</span><span>ЦПР</span>
            </div>
          </div>
          <div class="foot-col">
            <h4 class="foot-h">${esc(T("menu_catalog"))}</h4>
            <ul class="foot-list">
              <li><a class="foot-link" href="catalog.html#/c?cat=play">${esc(T("cat_play"))}</a></li>
              <li><a class="foot-link" href="catalog.html#/c?cat=sport">${esc(T("cat_sport"))}</a></li>
              <li><a class="foot-link" href="catalog.html#/c?cat=park">${esc(T("cat_park"))}</a></li>
              <li><a class="foot-link" href="catalog.html#/c?cat=flooring">${esc(T("cat_flooring"))}</a></li>
              <li><a class="foot-link" href="catalog.html#/c">${esc(T("all_products"))} →</a></li>
            </ul>
          </div>
          <div class="foot-col">
            <h4 class="foot-h">${esc(T("site"))}</h4>
            <ul class="foot-list">
              <li><a class="foot-link" href="${navHref("#aud")}">${esc(T("menu_aud"))}</a></li>
              <li><a class="foot-link" href="projects.html">${esc(T("menu_projects"))}</a></li>
              <li><a class="foot-link" href="uslugi.html">${esc(T("menu_services"))}</a></li>
              <li><a class="foot-link" href="${navHref("#brands")}">${esc(T("menu_brands"))}</a></li>
              <li><a class="foot-link" href="about.html">${esc(T("menu_about"))}</a></li>
              <li><a class="foot-link" href="blog.html">${esc(T("menu_blog"))}</a></li>
              <li><a class="foot-link" href="news.html">${esc(T("menu_news"))}</a></li>
            </ul>
          </div>
          <div class="foot-col foot-contact">
            <h4 class="foot-h">${esc(T("contacts_t"))}</h4>
            <p class="foot-addr">${esc(T("office_bg_addr"))}</p>
            <p class="foot-line"><a href="tel:+359894445492">+359 894 445 492</a> · <a href="mailto:office@infraconcept.bg">office@infraconcept.bg</a></p>
            <p class="foot-line"><span class="foot-sub">${esc(T("office_vn"))}:</span> <a href="tel:+359894445491">+359 894 445 491</a></p>
            <div class="foot-soc">
              <a href="https://www.facebook.com/infraconcept.bg/" target="_blank" rel="noopener">Facebook</a>
              <a href="https://www.instagram.com/infraconceptltd.3/" target="_blank" rel="noopener">Instagram</a>
              <a href="https://www.linkedin.com/company/infraconcept-ltd/" target="_blank" rel="noopener">LinkedIn</a>
              <a href="https://www.youtube.com/@infraconceptltd.5038" target="_blank" rel="noopener">YouTube</a>
            </div>
          </div>
        </div>
        <div class="foot-bar">
          <span id="footNote">${esc(T("foot_note"))}</span>
          <button class="to-top" id="toTop" type="button" aria-label="Top">↑</button>
        </div>
      </div>`;
    if (!host.__bound) {
      host.__bound = true;
      host.addEventListener("click", e => {
        if (e.target.closest("#toTop")) window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }
  }

  function init() {
    renderFooter();
    if (window.IC && IC.on) IC.on(w => { if (w === "lang") renderFooter(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  return { renderFooter };
})();
