/* forms.js — Native zero-branding HTML forms -> POST /api/contact with mailto: offline fallback (Item 19, D4=A). */
(function () {
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const DEFAULT_TO = "office@infraconcept.bg";

  function validate(payload) {
    const p = payload || {};
    const errors = [];
    const formType = String(p.formType || "contact").trim();
    const email = String(p.email || "").trim();
    const name = String(p.name || "").trim();
    const message = String(p.message || "").trim();

    if (!EMAIL_RE.test(email)) errors.push("Моля, въведете валиден имейл адрес.");
    if (formType !== "newsletter") {
      if (name.length < 2) errors.push("Моля, въведете име и фамилия.");
      if (message.length < 5) errors.push("Моля, опишете накратко вашето запитване (поне 5 символа).");
    }
    if (p.consent === false) {
      errors.push("Необходимо е да потвърдите съгласието си с Общите условия и обработката на данни.");
    }
    return { ok: errors.length === 0, errors };
  }

  function buildMailto(payload, to = DEFAULT_TO) {
    const p = payload || {};
    const subj = p.topic
      ? `Запитване: ${p.topic} — ${p.name || p.email || "Инфра Концепт"}`
      : `Запитване от сайта — ${p.name || p.email || "Инфра Концепт"}`;
    const lines = [
      p.name && `Име: ${p.name}`,
      p.organization && `Организация / Община: ${p.organization}`,
      p.location && `Населено място: ${p.location}`,
      p.email && `Имейл: ${p.email}`,
      p.phone && `Телефон: ${p.phone}`,
      p.topic && `Тема / Позиция: ${p.topic}`,
      p.attachmentNote && `Прикачен файл: ${p.attachmentNote}`,
      "",
      p.message || "",
    ].filter(v => v !== undefined && v !== null && v !== "");
    return `mailto:${to}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(lines.join("\n"))}`;
  }

  async function submit(payload) {
    const check = validate(payload);
    if (!check.ok) return { ok: false, status: 400, error: check.errors[0], errors: check.errors };
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        return { ok: true, status: res.status, id: data.id || "ok", fallback: false };
      }
      return { ok: false, status: res.status, error: data.error || "Грешка при изпращане." };
    } catch (_) {
      return { ok: true, status: 0, fallback: true, mailto: buildMailto(payload) };
    }
  }

  function readForm(form) {
    const fd = new FormData(form);
    const val = k => String(fd.get(k) || "").trim();
    const consentEl = form.querySelector('input[name="consent"]');
    const fileEl = form.querySelector('input[type="file"]');
    const fileName = fileEl && fileEl.files && fileEl.files[0] ? fileEl.files[0].name : "";
    return {
      formType: form.dataset.icForm || "contact",
      name: val("name"),
      organization: val("organization"),
      location: val("location"),
      email: val("email"),
      phone: val("phone"),
      topic: val("topic"),
      message: val("message"),
      attachmentNote: fileName,
      consent: consentEl ? !!consentEl.checked : true,
      honeypot: val("website"),
      page: (typeof location !== "undefined" && location.pathname) || "/",
    };
  }

  function bind(root) {
    const scope = root || (typeof document !== "undefined" ? document : null);
    if (!scope || typeof scope.querySelectorAll !== "function") return;
    const forms = Array.from(scope.querySelectorAll("form[data-ic-form]"));
    forms.forEach(form => {
      if (form.dataset.icBound === "1") return;
      form.dataset.icBound = "1";
      form.addEventListener("submit", async e => {
        e.preventDefault();
        const statusEl = form.querySelector("[data-form-status]");
        const submitBtn = form.querySelector('button[type="submit"]');
        const payload = readForm(form);
        if (payload.honeypot) return; // silent bot trap

        const check = validate(payload);
        if (!check.ok) {
          if (statusEl) {
            statusEl.textContent = check.errors[0];
            statusEl.className = "corp-form-status is-err";
          }
          return;
        }

        if (submitBtn) submitBtn.disabled = true;
        if (statusEl) {
          statusEl.textContent = "Изпращане…";
          statusEl.className = "corp-form-status";
        }
        const out = await submit(payload);
        if (submitBtn) submitBtn.disabled = false;

        if (out.ok && !out.fallback) {
          form.reset();
          if (statusEl) {
            statusEl.textContent = payload.formType === "newsletter"
              ? "Благодарим ви! Успешно се абонирахте за бюлетина на Инфра Концепт."
              : "Благодарим ви! Запитването ви е получено успешно. Наш представител ще се свърже с вас скоро.";
            statusEl.className = "corp-form-status is-ok";
          }
        } else if (out.ok && out.fallback) {
          if (statusEl) {
            statusEl.innerHTML = `Офлайн режим: <a href="${out.mailto}">отворете подготвения имейл до office@infraconcept.bg</a>.`;
            statusEl.className = "corp-form-status is-ok";
          }
          if (typeof location !== "undefined") location.href = out.mailto;
        } else if (statusEl) {
          statusEl.textContent = out.error || "Възникна грешка при изпращане.";
          statusEl.className = "corp-form-status is-err";
        }
      });
    });
  }

  window.IC_FORMS = { validate, buildMailto, submit, bind };
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => bind(document));
    else bind(document);
  }
})();
