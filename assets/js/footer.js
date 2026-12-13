/* footer.js — Unified global footer across all Infraconcept pages (Items 6, 15-18, 21). */
(function () {
  function rootPrefix(el) {
    if (el && el.dataset && typeof el.dataset.prefix === "string") return el.dataset.prefix;
    if (el && el.dataset && el.dataset.shell === "static") return "/";
    const p = (typeof window !== "undefined" && window.location && window.location.pathname) || "";
    if (/^\/(rosehill|sanisphere)\//.test(p)) return "../";
    return /^\/(p|brand|series|cat|audience|project)\//.test(p) ? "/" : "";
  }

  function buildFooterHtml(prefix) {
    return `<div class="ftr-inner">
      <div class="ftr-col ftr-col--brand">
        <a class="ftr-logo" href="${prefix}index.html" aria-label="Инфра Концепт"><img class="ftr-logo-img" src="${prefix}img/logo-infraconcept.png" alt="Инфра Концепт ООД" width="168" height="36"></a>
        <p class="ftr-desc">Проектиране, доставка и сертифициран монтаж на детски площадки, спортни съоръжения, градски мебели и ударопоглъщащи настилки в цяла България.</p>
        <div class="ftr-offices">
          <div>
            <strong>Централен офис Бургас</strong><br>
            Бургас 8000, ж-к Зорница, Комплекс Перла, бл. 7, партер, офис 1<br>
            <a href="tel:+359894445492">+359 894 445 492</a> · <a href="mailto:office@infraconcept.bg">office@infraconcept.bg</a>
          </div>
          <div>
            <strong>Регионален офис Варна</strong><br>
            Варна 9000 · Георги Петров (Северна България)<br>
            <a href="tel:+359894445491">+359 894 445 491</a> · <a href="mailto:georgi.petrov@infraconcept.bg">georgi.petrov@infraconcept.bg</a>
          </div>
        </div>
      </div>

      <div class="ftr-col">
        <h4>Каталог и продукти</h4>
        <ul>
          <li><a href="${prefix}catalog.html#/c?cat=play">Детски площадки</a></li>
          <li><a href="${prefix}catalog.html#/c?cat=sport">Спортно оборудване</a></li>
          <li><a href="${prefix}catalog.html#/c?cat=flooring">Настилки (EN 1177)</a></li>
          <li><a href="${prefix}catalog.html#/c?cat=park">Градски дизайн</a></li>
          <li><a href="${prefix}catalog.html#/c?cat=pieto">PIETO® пътна безопасност</a></li>
          <li><a href="${prefix}catalogs.html">PDF Каталози</a></li>
          <li><a href="${prefix}rosehill/index.html">Rosehill Group (7 дивизии)</a></li>
          <li><a href="${prefix}sanisphere/index.html">Sanisphere (Сухи тоалетни)</a></li>
        </ul>
      </div>

      <div class="ftr-col">
        <h4>Услуги</h4>
        <ul>
          <li><a href="${prefix}uslugi-personalizirani.html">Персонализирана площадка: дизайн и монтаж</a></li>
          <li><a href="${prefix}uslugi-montazh.html">Инсталиране от наши екипи</a></li>
          <li><a href="${prefix}uslugi-nastilki-narachnik.html">Омекотяващ под: как да го изберете</a></li>
          <li><a href="${prefix}uslugi-poseshtaemost-gdpr.html">Измерване на посещаемостта (GDPR)</a></li>
        </ul>
      </div>

      <div class="ftr-col">
        <h4>Компания</h4>
        <ul>
          <li><a href="${prefix}about.html">За нас</a></li>
          <li><a href="${prefix}filosofiya.html">Нашата философия</a></li>
          <li><a href="${prefix}matinale.html">La Matinale (Бюлетин)</a></li>
          <li><a href="${prefix}projects.html">Реализирани обекти</a></li>
          <li><a href="${prefix}karieri.html">Кариери</a></li>
          <li><a href="${prefix}kontakti.html">Контакти</a></li>
        </ul>
      </div>
    </div>

    <div class="ftr-bar">
      <span>© ${new Date().getFullYear()} Инфра Концепт ООД (Infraconcept Ltd.) · Официален представител и франчайз партньор на Playgones за България</span>
      <nav class="ftr-legal" aria-label="Правна информация">
        <a href="${prefix}obshi-usloviya.html">Общи условия за продажба</a>
        <a href="${prefix}kontakti.html">Контакти</a>
      </nav>
    </div>`;
  }

  function mount(host) {
    const el = host || (typeof document !== "undefined" ? document.getElementById("ftr") : null);
    if (!el) return false;
    const prefix = rootPrefix(el);
    el.innerHTML = buildFooterHtml(prefix);
    if (typeof el.setAttribute === "function") el.setAttribute("data-ftr-mounted", "1");
    return true;
  }

  window.IC_FOOTER = { mount, buildFooterHtml };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => mount());
    else mount();
  }
})();
