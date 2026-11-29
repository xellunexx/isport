# Env checks: file:// loading, mobile viewport, reduced motion, touch long-press.
import os, sys
sys.stdout.reconfigure(encoding="utf-8")
from playwright.sync_api import sync_playwright

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + (f"   [{extra}]" if extra else ""))
    if not cond: fails.append(name)

with sync_playwright() as pw:
    b = pw.chromium.launch()

    # 1. file:// scheme — the grid lives on catalog.html (index.html is editorial
    #    since the landing/catalogue split); bare state = browse hub + products tail
    page = b.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("file:///" + os.path.join(BASE, "catalog.html").replace("\\", "/"))
    page.wait_for_function("window.appReady === true", timeout=15000)
    page.wait_for_timeout(300)
    n = page.locator("#grid .dcard[data-tcat]").count()
    check("file:// loads + renders (bare = Dubai landing, 4 division cards)",
          n == 4 and not errors, f"{n} division cards; errors={errors[:2]}")
    page.close()

    # 2. mobile viewport + touch long-press commit — flat filters are always
    #    visible (no drawer); the old chip-wall/deck rows are gone
    ctx = b.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    page.goto("file:///" + os.path.join(BASE, "catalog.html#/c?brand=vinci").replace("\\", "/"))
    page.wait_for_function("window.appReady === true", timeout=15000)
    page.wait_for_timeout(300)
    check("mobile renders cards", page.locator("#grid .card").count() > 10)
    check("mobile flat filters visible (no drawer)", page.locator("#flatf .ff-row").count() >= 4)
    check("mobile: brand option marked .on", page.locator('#flatf .ff-opt[data-rv="vinci"].on').count() == 1)
    # long-press via touch: tap down, hold, up with touchscreen API is trickier; use dispatch pointer events
    # (plain taps now navigate to product.html — that path is covered by e2e_catmenu)
    page.evaluate("""() => {
      const c = document.querySelector('#grid .card');
      const r = c.getBoundingClientRect();
      c.dispatchEvent(new TouchEvent('touchstart', {bubbles:true, touches:[new Touch({identifier:1, target:c, clientX:r.x+30, clientY:r.y+30})]}));
    }""")
    page.wait_for_timeout(750)
    armed = page.evaluate("!document.getElementById('lens').hidden")
    check("touch long-press arms hover lens", armed)
    page.evaluate("""() => {
      const c = document.querySelector('#grid .card');
      c.dispatchEvent(new TouchEvent('touchend', {bubbles:true, changedTouches:[]}));
    }""")
    page.wait_for_timeout(300)
    check("touch release commits auto filters", page.evaluate("IC.state.auto.size") > 0, str(page.evaluate("IC.state.auto.size")))
    page.close(); ctx.close()

    # 3. reduced motion
    ctx = b.new_context(reduced_motion="reduce")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("file:///" + os.path.join(BASE, "catalog.html").replace("\\", "/"))
    page.wait_for_function("window.appReady === true", timeout=15000)
    page.wait_for_timeout(500)
    check("reduced-motion loads clean", not errors, "; ".join(errors[:2]))
    page.close(); ctx.close()
    b.close()

print("\n" + ("ALL ENV CHECKS PASS" if not fails else f"FAILURES: {fails}"))
sys.exit(1 if fails else 0)
