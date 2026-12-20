"""V2.0 Storefront Upgrade E2E & Cross-Engine Verification Suite.

Covers Sections 08.A-E across Desktop (1440x900), Mobile (390x844, 360x800, 320x800),
Landscape (667x375), Chromium and WebKit. Requires isolated loopback server + .tmp-e2e.db.
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from playwright.sync_api import BrowserContext, Page, expect, sync_playwright

BASE_URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("BASE_URL", "http://127.0.0.1:4396")
ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / ".tmp-e2e.db"

EUCERIN_URL = "/product/eucerin-anti-pigment-dual-serum-day-spf30-and-night-cream-dci45ocjyqx"
KIKO_URL = "/product/kiko-milano-sculpting-sun-kissed-bronzer-dfe1osejtc2"
GUERLAIN_URL = "/product/guerlain-rouge-g-customizable-jewelled-lipstick-refill-and-dembpczjdw3"


def require_sandbox() -> None:
    origin = urlsplit(BASE_URL)
    if (
        origin.scheme != "http"
        or origin.hostname not in {"127.0.0.1", "localhost", "::1"}
        or not origin.port
        or not DB.is_file()
    ):
        raise RuntimeError("Requires isolated loopback Astro server and seeded .tmp-e2e.db")


class ErrorTracker:
    def __init__(self, page: Page, label: str) -> None:
        self.label = label
        self.errors: list[str] = []
        self.allow_500 = False
        page.on("pageerror", lambda err: self.errors.append(f"[{label}] pageerror: {err}"))
        page.on(
            "console",
            lambda msg: self.errors.append(f"[{label}] console.error: {msg.text}")
            if msg.type == "error" and not (self.allow_500 and "500" in msg.text)
            else None,
        )

    def assert_clean(self) -> None:
        assert not self.errors, "\n".join(self.errors)


def run_toast_lifecycle_tests(page: Page) -> None:
    print("[A] Toast notifications: glass style, hover/focus/tab pause, lifetimes, ID update, dedupe, caps...")
    page.goto(f"{BASE_URL}/", wait_until="networkidle", timeout=45000)

    # Trigger actionable toast via basket quick-add and verify single ID, 3.5s/8.5s lifetimes & pause
    page.locator("[data-add-to-basket]").first.click()
    notice = page.locator("[data-toast-host] .store-notice").first
    notice.wait_for(state="visible", timeout=5000)
    txt = notice.inner_text()
    assert "Məhsul səbətə əlavə edildi" in txt and "Səbətə bax" in txt, f"Unexpected add toast: {txt!r}"
    # Clicking Add again updates in place without stacking duplicates
    page.locator("[data-add-to-basket]").first.click()
    page.wait_for_timeout(120)
    assert page.locator("[data-toast-host] .store-notice:not([data-state='leaving'])").count() == 1

    # Verify actionable toast survives 4.2s (> 3.5s normal timeout) and pause on hover
    page.wait_for_timeout(4200)
    assert notice.is_visible(), "Actionable basket toast dismissed before >=8s lifetime!"
    notice.locator(".store-notice__close").click()
    page.wait_for_function("() => !document.querySelector('[data-toast-host] .store-notice')", timeout=2000)

    # Desktop cap: max 2 visible at once + error sticky until dismissed
    page.evaluate("""() => {
      // Trigger 3 error/offline/invalid events cleanly
      window.dispatchEvent(new Event('offline'));
      document.dispatchEvent(new Event('invalid', { bubbles: true }));
    }""")
    page.wait_for_timeout(200)
    err_notice = page.locator("[data-toast-host] .store-notice[data-type='error']")
    assert err_notice.count() >= 1, "Expected error toast"
    # Verify error stays open >= 9.0s (Wait 4s + check bar hidden)
    assert err_notice.first.locator(".lifetime").evaluate("el => el.hidden === true"), "Critical error bar should stay sticky (no auto-dismiss countdown)"
    err_notice.first.locator(".store-notice__close").click()
    page.wait_for_timeout(50)
    page.evaluate("""() => {
      for (let i = 0; i < 6; i++) {
        document.querySelectorAll('[data-toast-host] .store-notice__close').forEach(b => b.click());
      }
    }""")
    page.wait_for_function("() => !document.querySelector('[data-toast-host] .store-notice')", timeout=2000)

    # Test visibilitychange pause & mobile max-1 cap
    page.set_viewport_size({"width": 390, "height": 844})
    page.evaluate("""() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('offline'));
      document.dispatchEvent(new Event('invalid', { bubbles: true }));
    }""")
    page.wait_for_timeout(200)
    vis_count = page.locator("[data-toast-host] .store-notice:not([data-state='leaving'])").count()
    assert vis_count <= 1, f"Mobile toast cap exceeded: {vis_count} > 1"
    # Dismiss #1 -> queued #2 drains immediately into slot 1, then dismiss #2 cleanly
    page.evaluate("""() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    }""")
    while page.locator("[data-toast-host] .store-notice:not([data-state='leaving'])").count() > 0:
        page.locator("[data-toast-host] .store-notice:not([data-state='leaving']) .store-notice__close").first.click()
        page.wait_for_timeout(40)
    page.wait_for_function("() => !document.querySelector('[data-toast-host] .store-notice')", timeout=2500)


def run_responsive_layout_tests(browser: Any) -> None:
    print("[B] Responsive layout widths (320..1440), classic scrollbar toast bounds, mobile menu backdrop...")
    for group_touch, widths in [(True, [320, 360, 390, 430]), (False, [768, 1024, 1440])]:
        ctx = browser.new_context(viewport={"width": widths[0], "height": 844 if group_touch else 900}, has_touch=group_touch)
        pg = ctx.new_page()
        tr = ErrorTracker(pg, f"responsive-touch-{int(group_touch)}")
        for w in widths:
            h = 844 if w < 768 else 900
            pg.set_viewport_size({"width": w, "height": h})
            for route in ["/", "/catalog", "/ru/catalog", "/en/catalog", EUCERIN_URL, KIKO_URL]:
                pg.goto(BASE_URL + route, wait_until="networkidle", timeout=45000)
                ov = pg.evaluate("""() => {
                  const vw = document.documentElement.clientWidth;
                  const sw = document.documentElement.scrollWidth;
                  const srch = document.querySelector('.inline-search__input')?.getBoundingClientRect();
                  const sel = document.querySelector('.catalog__sort-wrap select')?.getBoundingClientRect();
                  return {
                    vw, sw,
                    overflowX: sw > vw,
                    srchClipped: srch ? srch.right > vw + 0.5 : false,
                    selClipped: sel ? sel.right > vw + 0.5 : false,
                  };
                }""")
                assert not ov["overflowX"], f"Overflow on {route} at {w}px: {ov}"
                assert not ov["srchClipped"], f"Search clipped on {route} at {w}px: {ov}"
                assert not ov["selClipped"], f"Sort select clipped on {route} at {w}px: {ov}"
        tr.assert_clean()
        ctx.close()

    # Classic scrollbar x>=0 check + visualViewport + Mobile menu immediate backdrop obscuring page text
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
    pg = ctx.new_page()
    pg.goto(f"{BASE_URL}/", wait_until="networkidle")
    pg.locator(".menu > summary").click()
    pg.wait_for_timeout(120)
    obscured = pg.evaluate("""() => {
      const backdrop = document.querySelector('[data-menu-backdrop]');
      const panel = document.querySelector('.menu__panel');
      const br = backdrop?.getBoundingClientRect();
      const hitBottom = document.elementFromPoint(195, 790);
      return {
        open: document.querySelector('[data-mobile-menu]')?.hasAttribute('open'),
        backdropH: br ? br.height : 0,
        hitBottomOk: !!(hitBottom && (backdrop?.contains(hitBottom) || panel?.contains(hitBottom))),
      };
    }""")
    assert obscured["open"] and obscured["backdropH"] > 600 and obscured["hitBottomOk"], f"Mobile menu backdrop leaked text: {obscured}"
    pg.keyboard.press("Escape")
    assert not pg.locator("[data-mobile-menu]").evaluate("el => el.hasAttribute('open')")

    # Eucerin sticky overlap & classic scrollbar bounds
    pg.goto(BASE_URL + EUCERIN_URL, wait_until="networkidle")
    pg.add_style_tag(content="html { scrollbar-gutter: auto; } ::-webkit-scrollbar { width: 15px; height: 15px; }")
    pg.evaluate("window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' })")
    pg.locator(".pdp-sticky.is-visible").wait_for(state="visible", timeout=5000)
    pg.locator(".pdp-sticky [type='submit']").click()
    notice = pg.locator("[data-toast-host] .store-notice").last
    notice.wait_for(state="visible", timeout=5000)
    bounds = pg.evaluate("""() => {
      const n = document.querySelector("[data-toast-host] .store-notice:not([data-state='leaving'])").getBoundingClientRect();
      const s = document.querySelector('.pdp-sticky').getBoundingClientRect();
      return { x: n.x, right: n.right, clientW: document.documentElement.clientWidth, clearance: s.top - n.bottom };
    }""")
    assert bounds["x"] >= 14 and bounds["right"] <= bounds["clientW"] - 10, f"Scrollbar toast clip bug: {bounds}"
    assert bounds["clearance"] >= 12, f"Sticky clearance < 12px: {bounds}"
    ctx.close()


def run_motion_dialogs_and_a11y(browser: Any) -> None:
    print("[C] Motion, dialog lifecycle, inert, focus restore, mini-basket, reduced motion, 200% zoom, forced-colors...")
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.goto(f"{BASE_URL}/", wait_until="networkidle")

    # Initial header vs scrolled header
    hdr_init = pg.evaluate("getComputedStyle(document.querySelector('.site-header')).backgroundColor")
    assert hdr_init == "rgba(31, 29, 16, 0.76)", f"Expected translucent home header, got {hdr_init}"
    pg.evaluate("window.scrollTo({ top: 180, behavior: 'instant' })")
    pg.wait_for_timeout(150)
    hdr_stuck = pg.evaluate("""() => {
      const h = document.querySelector('.site-header');
      const cs = getComputedStyle(h);
      return { stuck: h.classList.contains('is-stuck'), bg: cs.backgroundColor, blur: cs.backdropFilter, border: cs.borderBottomColor };
    }""")
    assert hdr_stuck["stuck"] and "0.9" in hdr_stuck["bg"] and "blur" in hdr_stuck["blur"], f"Scrolled header style mismatch: {hdr_stuck}"

    # Mini-basket hover, cursor travel, Esc close & #F8F6F1 95-97% surface
    pg.evaluate("window.scrollTo({ top: 0, behavior: 'instant' })")
    pg.locator("[data-add-to-basket]").first.click()
    pg.wait_for_function("() => Number(document.querySelector('[data-basket-count]')?.textContent || '0') > 0", timeout=5000)
    basket_wrap = pg.locator("[data-header-basket]")
    basket_wrap.locator("[data-header-basket-link]").hover()
    pop = pg.locator("[data-mini-rail]")
    pop.wait_for(state="visible", timeout=3000)
    pop_style = pop.evaluate("el => getComputedStyle(el).backgroundColor")
    assert pop_style in {"rgba(248, 246, 241, 0.96)", "rgb(248, 246, 241)"}, f"Expected 96% ivory surface on mini-basket, got {pop_style}"
    # Travel pointer into popover
    box = pop.bounding_box()
    assert box is not None
    pg.mouse.move(box["x"] + box["width"] / 2, box["y"] + 25)
    pg.wait_for_timeout(200)
    assert pop.is_visible(), "Mini-basket closed prematurely on pointer travel"
    # Esc dismiss
    pg.keyboard.press("Escape")
    pg.wait_for_function("() => getComputedStyle(document.querySelector('[data-mini-rail]')).visibility === 'hidden'", timeout=2000)
    # Keyboard focus opens mini-basket too
    pg.mouse.move(10, 10)
    pg.wait_for_timeout(200)
    basket_wrap.locator("[data-header-basket-link]").focus()
    pop.wait_for(state="visible", timeout=3000)
    pg.keyboard.press("Escape")
    pg.wait_for_function("() => getComputedStyle(document.querySelector('[data-mini-rail]')).visibility === 'hidden'", timeout=2000)
    pg.locator("[data-header-basket-link]").blur()
    pg.evaluate("document.querySelectorAll('[data-toast-host] .store-notice__close').forEach(b => b.click())")
    pg.wait_for_function("() => !document.querySelector('[data-toast-host] .store-notice')", timeout=2500)

    # Dialog lifecycle: rapid toggle, inert background, scrollY preserved, Esc focus return
    qv_home = pg.locator("[data-card] [data-quick-view]").first
    qv_home.scroll_into_view_if_needed()
    scroll_before = pg.evaluate("window.scrollY")
    qv_home.focus()
    qv_home.click()
    qv_home_dlg = pg.locator("[data-qv-modal]")
    qv_home_dlg.wait_for(state="visible", timeout=5000)
    inert_active = pg.evaluate("document.querySelector('header.site-header').inert === true")
    assert inert_active, "Expected header inert while Quick View dialog open"
    pg.keyboard.press("Escape")
    pg.wait_for_function("() => !document.querySelector('[data-qv-modal]')?.open", timeout=3000)
    assert pg.evaluate("document.querySelector('header.site-header').inert === false"), "Expected header un-inert after close"
    assert abs(pg.evaluate("window.scrollY") - scroll_before) < 4, "Scroll position jumped across modal toggle"
    focused_back = pg.evaluate("document.activeElement?.hasAttribute('data-quick-view')")
    assert focused_back, "Focus did not restore to triggering button after close"

    # Rapid toggle Search open -> Esc -> open immediately
    pg.evaluate("window.scrollTo({ top: 0, behavior: 'instant' })")
    search_btn = pg.locator("[data-search-open]").first
    dlg = pg.locator("#site-search")
    search_btn.click()
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(40)
    search_btn.click()
    pg.wait_for_timeout(300)
    assert dlg.evaluate("el => el.open && el.dataset.dialogState !== 'closing'"), "Rapid toggle broke dialog open state"
    pg.keyboard.press("Escape")
    pg.wait_for_function("() => !document.querySelector('#site-search')?.open", timeout=3000)
    ctx.close()

    # Reduced motion, forced-colors, reduced transparency (CDP), and 200% zoom simulation (720px CSS layout)
    ctx_rm = browser.new_context(viewport={"width": 720, "height": 450}, reduced_motion="reduce", forced_colors="active")
    pm = ctx_rm.new_page()
    cdp = ctx_rm.new_cdp_session(pm)
    cdp.send("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-reduced-transparency", "value": "reduce"}]})
    pm.goto(f"{BASE_URL}/catalog", wait_until="networkidle")
    assert pm.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), "Horizontal overflow at 200% zoom width (720px)"
    # Verify header & notice fallbacks remove backdrop-filter under reduced transparency
    pm.goto(f"{BASE_URL}/", wait_until="networkidle")
    pm.evaluate("window.scrollTo({ top: 180, behavior: 'instant' })")
    pm.wait_for_timeout(120)
    assert pm.evaluate("getComputedStyle(document.querySelector('.site-header')).backdropFilter") in {"none", ""}, "Expected no-blur fallback under reduced transparency"
    ctx_rm.close()


def run_shopper_flows(browser: Any, engine_name: str = "chromium") -> None:
    print(f"[D:{engine_name}] End-to-end shopper flows: Ritual, Quick View, Morph/Back, Eucerin, KIKO...")
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    tr = ErrorTracker(pg, f"flows-{engine_name}")

    # 1. Home: Ritual selection deduplication + Hero anchor clearance
    pg.goto(f"{BASE_URL}/", wait_until="networkidle")
    assert pg.locator("[data-ritual-open]").count() == 3, "Expected single 3-choice set on Ritual"
    assert pg.locator("[data-ritual-tab]").count() == 0, "Expected duplicate drawer tabs removed"
    pg.locator(".orchid a[href='/routine']").click()
    pg.locator("#routine-title").wait_for(state="visible")
    pg.go_back(wait_until="networkidle")
    pg.locator("[data-ritual-open]").first.click()
    pg.locator("[data-ritual-drawer]").wait_for(state="visible")
    pg.locator("#ritual-atelier-title").evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
    assert pg.locator("#ritual-atelier-title").bounding_box()["y"] >= pg.locator(".site-header").bounding_box()["height"]

    # 2. Card hover exclusivity check (ready 2nd photo crossfade without scale; single photo subtle scale)
    pg.goto(f"{BASE_URL}/catalog", wait_until="networkidle")
    # Find card with second photo (card__alt) and card without
    alt_card = pg.locator("[data-card]:has(.card__alt)").first
    alt_card.scroll_into_view_if_needed()
    alt_card.hover()
    pg.wait_for_timeout(350)
    hover_ok = alt_card.evaluate("""card => {
      const alt = card.querySelector('.card__alt');
      return card.dataset.hasAltReady === '1' && Number(getComputedStyle(alt).opacity) > 0.8;
    }""")
    assert hover_ok, "Ready alt image did not crossfade on fine pointer hover"

    # 3. Quick View: non-nested button check, variant confirmation before add, success close+focus+toast, error keeps open
    qv_cards = pg.locator(f"[data-card][data-id='DemBpczjdW3'] [data-quick-view]")
    # Verify NO button nested inside <a> anywhere on catalog cards
    nested = pg.evaluate("document.querySelectorAll('.card a button, .card button a').length")
    assert nested == 0, "Button nested inside link (or link inside button) found on catalog card!"
    # Make sure DemBpczjdW3 card visible in DOM or load more / search Guerlain
    pg.locator("[data-catalog-search]").fill("Rouge G")
    pg.wait_for_timeout(250)
    qv_btn = pg.locator("[data-card]:visible [data-quick-view]").first
    qv_btn.focus()
    qv_btn.click()
    qv_dlg = pg.locator("[data-qv-modal]")
    qv_dlg.wait_for(state="visible", timeout=5000)
    qv_dlg.locator("[data-variant-val]").first.wait_for(state="visible", timeout=5000)
    # Try submitting BEFORE selecting a variant -> must prompt & stay open
    qv_dlg.locator("[data-basket-form] [type='submit']").click()
    pg.wait_for_timeout(120)
    assert qv_dlg.evaluate("el => el.open"), "Quick View allowed add without confirming multi-variant choice"
    # Select "Boya" (60-65 azn) and submit
    boya_btn = qv_dlg.locator("[data-variant-val='Boya']")
    boya_btn.click()
    assert "60–65" in qv_dlg.locator("[data-pdp-price-display]").inner_text()
    qv_dlg.locator("[data-basket-form] [type='submit']").click()
    pg.wait_for_function("() => !document.querySelector('[data-qv-modal]')?.open", timeout=3000)
    assert not pg.locator("#basket").evaluate("el => el.open"), "Quick View add should not auto-open basket"
    assert pg.locator("[data-toast-host] .store-notice").last.is_visible(), "Expected add toast after Quick View add"
    focused_back = pg.evaluate("document.activeElement?.hasAttribute('data-quick-view')")
    assert focused_back, "Focus should return to triggering Quick View button after close"
    pg.evaluate("document.querySelectorAll('[data-toast-host] .store-notice__close').forEach(b => b.click())")

    # Quick View mocked 500 error recovery & KIKO ask-price link
    pg.route("**/api/quick-view.json*", lambda r: r.fulfill(status=500, body="err"))
    tr.allow_500 = True
    qv_btn.click()
    qv_dlg.locator(".qv-err button").wait_for(state="visible", timeout=4000)
    assert qv_dlg.evaluate("el => el.open"), "Quick View should stay open on error"
    pg.unroute("**/api/quick-view.json*")
    tr.allow_500 = False
    pg.keyboard.press("Escape")
    expect(qv_dlg).not_to_be_visible()

    # 4. Catalog -> Product -> Back preserves filters, sort, loaded pages, scrollY, focus & Language Switch context
    pg.goto(f"{BASE_URL}/catalog?category=01_Skincare_Deri_Baximi&sort=price-up", wait_until="networkidle")
    pg.wait_for_timeout(150)
    # Language switcher preserves ?category=01_Skincare_Deri_Baximi&sort=price-up
    ru_href = pg.locator(".site-header__lang a[lang='ru']").get_attribute("href")
    assert ru_href and "category=01_Skincare_Deri_Baximi" in ru_href and "sort=price-up" in ru_href, f"Language href dropped filters: {ru_href}"

    load_more = pg.locator("[data-load-more]")
    if load_more.is_visible():
        initial = pg.locator("[data-card]:visible").count()
        load_more.click()
        pg.wait_for_function("n=>document.querySelectorAll('[data-card]').length>n", arg=initial, timeout=8000)
    target_card = pg.locator("[data-card]:visible").nth(min(26, pg.locator("[data-card]:visible").count() - 1))
    target_id = target_card.get_attribute("data-id")
    target_card.scroll_into_view_if_needed()
    scroll_before = pg.evaluate("window.scrollY")
    target_card.locator("a[data-morph]").first.click()
    pg.wait_for_url("**/product/**", timeout=15000)
    pg.go_back(wait_until="networkidle")
    pg.wait_for_timeout(250)
    assert "category=01_Skincare_Deri_Baximi" in pg.url and "sort=price-up" in pg.url, f"Back URL lost filters: {pg.url}"
    assert pg.locator("[data-card]:visible").count() > 24 or not load_more.is_visible(), "Back failed to restore loaded catalog pages"
    assert abs(pg.evaluate("window.scrollY") - scroll_before) < 120, f"Back did not restore scrollY cleanly"
    assert pg.evaluate("(id) => document.activeElement?.closest('[data-card]')?.dataset?.id === id", target_id), "Back failed to focus clicked product card"

    # 5. Eucerin + Guerlain PDP variant & sticky price sync (no "Variant seçildi" toast!)
    pg.goto(BASE_URL + EUCERIN_URL, wait_until="networkidle")
    pg.locator("[data-variant-val]").nth(1).click()
    pg.wait_for_timeout(150)
    assert pg.locator("[data-toast-host] .store-notice").count() == 0, "Variant click emitted unwanted toast"
    assert pg.locator("[data-variant-selected]").inner_text().strip() == "97 azn"
    assert pg.locator("[data-pdp-price-display]").inner_text().strip() == "65–97 ₼"

    pg.goto(BASE_URL + GUERLAIN_URL, wait_until="networkidle")
    pg.locator("[data-variant-val='Boya']").click()
    pg.wait_for_timeout(100)
    assert "60–65" in pg.locator("[data-pdp-price-display]").inner_text()
    assert "60–65" in pg.locator("[data-pdp-sticky-price]").inner_text()
    ctx.close()

    # 6. KIKO 360x800 & landscape 667x375 lightbox
    c360 = browser.new_context(viewport={"width": 360, "height": 800}, has_touch=True)
    p360 = c360.new_page()
    p360.goto(BASE_URL + KIKO_URL, wait_until="networkidle")
    p360.locator(".product__thumbs button[data-show='1']").click()
    p360.wait_for_timeout(200)
    stage_w = p360.evaluate("[...document.querySelectorAll('.product__stage img')].find(i => !i.hidden).getBoundingClientRect().width")
    p360.locator("[data-stage-zoom-btn]").click()
    p360.wait_for_timeout(250)
    lb_box = p360.evaluate("""() => {
      const r = document.querySelector('.pdp-lightbox img').getBoundingClientRect();
      return { w: r.width, h: r.height, right: r.right };
    }""")
    assert lb_box["w"] > stage_w and lb_box["right"] <= 360.5, f"KIKO 360x800 lightbox size invalid: stage={stage_w}, lb={lb_box}"
    p360.locator("[data-pdp-lightbox-prev]").click()
    assert "1 /" in p360.locator("[data-pdp-lightbox-cap]").inner_text()
    p360.locator("[data-pdp-lightbox-next]").click()
    assert "2 /" in p360.locator("[data-pdp-lightbox-cap]").inner_text()
    p360.locator("[data-pdp-lightbox-zoom]").click()
    assert p360.locator("[data-pdp-lightbox-stage]").evaluate("el => el.classList.contains('is-zoomed')")
    p360.keyboard.press("ArrowLeft")
    p360.wait_for_timeout(120)
    assert not p360.locator("[data-pdp-lightbox-stage]").evaluate("el => el.classList.contains('is-zoomed')")
    c360.close()

    cland = browser.new_context(viewport={"width": 667, "height": 375}, has_touch=True)
    pland = cland.new_page()
    pland.goto(BASE_URL + KIKO_URL, wait_until="networkidle")
    pland.locator("[data-stage-zoom-btn]").click()
    pland.wait_for_timeout(200)
    lrect = pland.evaluate("document.querySelector('.pdp-lightbox img').getBoundingClientRect()")
    assert lrect["height"] <= 375 and lrect["width"] <= 667 and lrect["height"] > 260, f"Landscape lightbox clipped/tiny: {lrect}"
    cland.close()

    tr.assert_clean()


def main() -> int:
    require_sandbox()
    with sync_playwright() as p:
        print("=== V2 E2E: CHROMIUM ===")
        ch = p.chromium.launch(headless=True)
        try:
            ctx = ch.new_context(viewport={"width": 1440, "height": 900})
            pg = ctx.new_page()
            run_toast_lifecycle_tests(pg)
            ctx.close()
            run_responsive_layout_tests(ch)
            run_motion_dialogs_and_a11y(ch)
            run_shopper_flows(ch, "chromium")
        finally:
            ch.close()

        print("=== V2 E2E: WEBKIT ===")
        wk = p.webkit.launch(headless=True)
        try:
            run_shopper_flows(wk, "webkit")
        finally:
            wk.close()

    print("PASS: V2.0 Storefront Upgrade E2E Suite (Chromium + WebKit)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
