/* aud-icons.js — Shared 6 architectural SVG pictograms for "ЗА КОГО" (Item 5).
   Zero runtime dependencies; consumed by header.js popover and audience grids. */
(function () {
  const ICONS = {
    uchilishta: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 54h48"/><path d="M11 54V30h12"/><path d="M53 54V30H41"/><path d="M23 54V22l9-7 9 7v32"/><path d="M32 15V8h6l-1.5 2.5L38 13h-6"/><circle cx="32" cy="24" r="3"/><path d="M27 54V42a5 5 0 0 1 10 0v12"/><path d="M23 51h18M25 54h14"/><path d="M15 35h3M15 41h3M15 47h3M46 35h3M46 41h3M46 47h3M27 32h3M34 32h3"/></svg>`,
    "detski-gradini": `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 54h48"/><path d="M24 22l8-10 8 10H24z"/><path d="M26 22v32M38 22v32"/><rect x="28.5" y="26" width="7" height="7"/><path d="M26 36h12"/><circle cx="32" cy="45" r="4.5"/><path d="M26 36c-6 0-7 7-11 13-1.5 2.2-3 4-4.5 5H17c2-2 3.5-5 5-8 1.4-2.8 2.4-4 4-4"/><path d="M38 38l12 16M40.5 42h4M43 46h4.5M45.5 50h4.5"/></svg>`,
    hoteli: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 54h48"/><rect x="19" y="13" width="26" height="9"/><path d="M15 22h34v32H15z"/><path d="M25 17.5h1M31.5 17.5h1M38 17.5h1" stroke-width="2.4"/><path d="M19 27h26M19 32h26M19 37h26M19 42h26"/><path d="M26 54v-8h12v8M32 46v8"/><circle cx="14" cy="45" r="4" fill="var(--panel,#fff)"/><path d="M14 49v5"/><circle cx="50" cy="45" r="4" fill="var(--panel,#fff)"/><path d="M50 49v5"/></svg>`,
    obshtini: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 54h48"/><path d="M22 16h28v38H22z"/><path d="M20 13h32v3H20z"/><path d="M12 27h10v27H12z"/><path d="M10 24h12v3H10z"/><path d="M15 32v18M19 32v18"/><path d="M36 20l5 2v5c0 3.5-2.2 5.8-5 7-2.8-1.2-5-3.5-5-7v-5l5-2z"/><path d="M26 54V39h20v15M30 43v11M36 43v11M42 43v11"/></svg>`,
    stroiteli: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 54h48"/><path d="M15 54V26l11-14v42"/><path d="M26 17l10 6v31"/><path d="M36 20h13v34"/><path d="M39 17h7v3"/><path d="M20 28v10M23 24v14M30 27v11M33 29v9M41 25h5M41 30h5M41 35h5"/><path d="M13 54v-6a12 9 0 0 1 24 0v6" fill="var(--panel,#fff)"/><path d="M15 48h20M17 51h16"/></svg>`,
    arhitekti: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 14h26v26H22z"/><path d="M25 17h11v6M45 17v20H25V17"/><path d="M36 17v20M25 27h20" stroke-dasharray="3 3"/><path d="M22 46h26M22 43v6M48 43v6M25 46l-3 0M45 46l3 0"/><path d="M15 14v26M12 14h6M12 40h6"/><path d="M11 26l3 3m0-3l-3 3M34 50l3 3m0-3l-3 3"/></svg>`,
  };

  const LIST = [
    {
      slug: "uchilishta",
      label: { bg: "Училища", en: "Schools", ro: "Școli", el: "Σχολεία", sr: "Škole", mk: "Училишта", sq: "Shkolla" },
      sub: { bg: "Дворове и спортни зони по БДС EN 1176", en: "Schoolyards & sports zones to EN 1176" },
    },
    {
      slug: "detski-gradini",
      label: { bg: "Детски градини", en: "Kindergartens", ro: "Grădinițe", el: "Νηπιαγωγεία", sr: "Vrtići", mk: "Градинки", sq: "Kopshte" },
      sub: { bg: "Безопасни съоръжения и настилки за 0–6 г.", en: "Safe play & surfacing for ages 0–6" },
    },
    {
      slug: "hoteli",
      label: { bg: "Хотели", en: "Hotels & Resorts", ro: "Hoteluri", el: "Ξενοδοχεία", sr: "Hoteli", mk: "Хотели", sq: "Hotele" },
      sub: { bg: "Атрактивни площадки и паркови зони за гости", en: "Resort playgrounds & leisure zones" },
    },
    {
      slug: "obshtini",
      label: { bg: "Общини", en: "Municipalities", ro: "Primării", el: "Δήμοι", sr: "Opštine", mk: "Општини", sq: "Bashki" },
      sub: { bg: "Паркове, алеи и обществени пространства до ключ", en: "Turnkey parks & public spaces" },
    },
    {
      slug: "stroiteli",
      label: { bg: "Строители", en: "Contractors", ro: "Constructori", el: "Κατασκευαστές", sr: "Izvođači", mk: "Градители", sq: "Ndërtues" },
      sub: { bg: "Оборудване и специализирани настилки по проект", en: "Project equipment & specialized surfacing" },
    },
    {
      slug: "arhitekti",
      label: { bg: "Архитекти", en: "Architects", ro: "Arhitecți", el: "Αρχιτέκτονες", sr: "Arhitekte", mk: "Архитекти", sq: "Arkitektë" },
      sub: { bg: "Каталог, технически спецификации и чертежи", en: "Catalog, CAD drawings & specifications" },
    },
  ];

  window.IC_AUD_ICONS = ICONS;
  window.IC_AUD_LIST = LIST;
})();
