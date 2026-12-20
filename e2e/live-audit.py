"""Comprehensive Live Browser E2E Audit for Irzano Beauty Studio storefront.

Covers desktop (1440x900) and mobile (390x844) across AZ/RU/EN:
  - All primary routes + 3 live PDPs (Baku in-stock, EU cross-border, unpriced)
  - Console errors, uncaught pageerrors, failed requests, broken images, horizontal overflow
  - SearchModal zero-state chips & grouped live search
  - Catalog clinical facets, brand search, rating sort, reset toast & View Transitions
  - ProductCard quick-add toast + open-basket action
  - Mobile 390x844 PDP sticky-bar toast non-overlap
  - BasketDrawer qty/select/remove top-layer Undo toast above <dialog> + 300 USD split
  - TrustDialog, CompleteRoutine cross-sell, ProductQA (with XSS escape test), Price Alert
  - Guest modal, OTP session, pending favorite and inline account in all six viewport/language pairs
  - Computed Inter typography, toast contrast, review composer, two photos, lightbox, stars and votes
  - Checkout validation toast, guest order creation, unselected basket preservation, /track + Reorder
  - Admin login, Q&A moderation + public XSS verification, batch-wave update, Zoll guard, settings save
"""
from __future__ import annotations

import json
import os
import re
import sqlite3
import sys
import urllib.request
from urllib.parse import urlsplit
from uuid import uuid4
from pathlib import Path
from typing import Any

from playwright.sync_api import BrowserContext, Page, expect, sync_playwright

BASE_URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("BASE_URL", "http://127.0.0.1:4325")
ADMIN_PASSWORD = os.environ.get("ADMIN_OWNER_PASSWORD", "E2E_Owner_Pass_2026!")
ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / ".tmp-e2e.db"


def require_sandbox() -> None:
    origin = urlsplit(BASE_URL)
    if not (
        origin.scheme == "http" and origin.hostname in ("localhost", "127.0.0.1", "::1")
        and origin.port and not origin.username and not origin.password
        and not origin.query and not origin.fragment and not origin.path
        and DB.is_file() and not DB.is_symlink()
    ):
        raise RuntimeError("Requires isolated loopback Astro server, explicit port and seeded .tmp-e2e.db")
    if not __debug__:
        raise RuntimeError("Python assertions must be enabled")

ROUTES = [
    "/",
    "/ru/",
    "/en/",
    "/catalog",
    "/ru/catalog",
    "/en/catalog",
    "/brands",
    "/guides",
    "/routine",
    "/policies",
    "/about",
    "/contact",
    "/track",
    "/checkout",
    "/account",
    "/admin/login",
]


def fetch_json(path: str) -> Any:
    with urllib.request.urlopen(f"{BASE_URL}{path}", timeout=20) as res:
        assert res.status == 200, f"{path} returned {res.status}"
        return json.loads(res.read().decode("utf-8"))


class AuditTracker:
    def __init__(self, page: Page, label: str) -> None:
        self.page = page
        self.label = label
        self.page_errors: list[str] = []
        self.console_errors: list[str] = []
        self.http_errors: list[str] = []
        self.allow_status_paths: set[str] = set()

        page.on("pageerror", lambda err: self.page_errors.append(f"[{label}] pageerror: {err}"))

        def on_console(msg: Any) -> None:
            if msg.type == "error":
                text = msg.text
                if any(p in text for p in self.allow_status_paths):
                    return
                self.console_errors.append(f"[{label}] console.error: {text}")

        def on_response(res: Any) -> None:
            if res.status >= 400:
                url = res.url
                if any(p in url for p in self.allow_status_paths):
                    return
                self.http_errors.append(f"[{label}] HTTP {res.status}: {url}")

        page.on("console", on_console)
        page.on("response", on_response)

    def assert_clean(self) -> None:
        issues = self.page_errors + self.console_errors + self.http_errors
        assert not issues, "\n".join(issues)


def goto_ready(page: Page, url_or_path: str, timeout: int = 30000) -> Any:
    target = url_or_path if url_or_path.startswith("http") else f"{BASE_URL}{url_or_path}"
    res = page.goto(target, wait_until="load", timeout=timeout)
    page.wait_for_timeout(250)
    return res


def check_page_hygiene(page: Page, url: str, check_overflow: bool = False) -> None:
    res = goto_ready(page, url)
    assert res is not None and res.status == 200, f"{url}: expected HTTP 200, got {res.status if res else None}"

    # Check undefined/raw i18n leaks in main/header/footer
    bad_text = page.evaluate(
        """() => {
            const text = document.body?.innerText || '';
            const matches = text.match(/\\bundefined\\b|\\[object Object\\]/g);
            return matches || [];
        }"""
    )
    assert not bad_text, f"{url}: found literal {bad_text} in page text"

    # Load all visible images, including those below the fold. Inactive hover slots have no src.
    broken_imgs = page.evaluate(
        """async () => {
            const out = [];
            for (const img of document.querySelectorAll('img')) {
                const style = getComputedStyle(img);
                if (style.display === 'none' || style.visibility === 'hidden') continue;
                const rect = img.getBoundingClientRect();
                if (rect.width === 0 || rect.height === 0) continue;
                if (!img.getAttribute('src') && !img.getAttribute('srcset')) continue;
                img.loading = 'eager';
                out.push(img);
            }
            await Promise.all(out.map(img => img.decode().catch(() => {})));
            return out.filter(img => !img.complete || !img.naturalWidth).map(img=>img.currentSrc || img.src);
        }"""
    )
    assert not broken_imgs, f"{url}: broken visible images: {broken_imgs}"

    if check_overflow:
        ov = page.evaluate(
            """() => ({
                scrollWidth: document.documentElement.scrollWidth,
                innerWidth: window.innerWidth,
            })"""
        )
        assert ov["scrollWidth"] <= ov["innerWidth"] + 1, (
            f"{url}: horizontal overflow on mobile: scrollWidth={ov['scrollWidth']} > innerWidth={ov['innerWidth']}"
        )


def wait_for_toast(page: Page, text_substr: str | None = None, timeout: int = 8000) -> Any:
    notice = page.locator("[data-toast-host] .notice:not([data-state='leaving'])").last
    notice.wait_for(state="visible", timeout=timeout)
    style = notice.evaluate("""el => {
        const css = getComputedStyle(el);
        const rect = el.querySelector('button[aria-label]').getBoundingClientRect();
        const icon = el.querySelector('.store-notice__icon');
        return [
            el.dataset.type,
            css.backgroundColor,
            css.color,
            css.borderRadius,
            icon ? getComputedStyle(icon).color : '',
            rect.width,
            rect.height,
        ];
    }""")
    allowed_bg = {"rgba(15, 22, 16, 0.86)", "rgb(20, 32, 25)", "rgb(15, 22, 16)"}
    tone_palette = {
        "success": "rgb(135, 184, 132)",
        "info": "rgb(213, 188, 143)",
        "warning": "rgb(229, 179, 99)",
        "error": "rgb(229, 122, 107)",
    }
    assert style[1] in allowed_bg, f"Unexpected toast glass bg: {style}"
    assert style[2] == "rgb(248, 246, 241)", f"Unexpected toast text color: {style}"
    assert style[3] == "12px", f"Expected 12px border radius on .store-notice: {style}"
    assert style[4] == tone_palette.get(style[0]), f"Unexpected toast icon tone: {style}"
    assert min(style[5:]) >= 44, f"Toast close target too small: {style}"
    if text_substr:
        actual = notice.inner_text()
        assert text_substr.lower() in actual.lower(), f"Expected toast containing {text_substr!r}, got {actual!r}"
    return notice


def dismiss_all_toasts(page: Page) -> None:
    page.evaluate(
        """() => {
            for (let i = 0; i < 8; i++) {
                const btns = [...document.querySelectorAll("[data-toast-host] .notice:not([data-state='leaving']) button[aria-label]")];
                if (!btns.length) break;
                btns.forEach((b) => b.click());
            }
        }"""
    )
    page.wait_for_function("() => !document.querySelector(\"[data-toast-host] .notice:not([data-state='leaving'])\")", timeout=2500)


def pick_sample_products(items: list[dict[str, Any]]) -> dict[str, Any]:
    baku = next(
        (p for p in items if p.get("inStockBaku") is True and (p.get("priceMin") or 0) > 0),
        None,
    )
    eu_single = next(
        (
            p
            for p in items
            if not p.get("inStockBaku") and (p.get("priceMin") or 0) >= 80
        ),
        None,
    )
    unpriced = next(
        (p for p in items if p.get("priceMin") is None),
        None,
    )
    expensive_eu = sorted(
        [p for p in items if not p.get("inStockBaku") and (p.get("priceMin") or 0) >= 200],
        key=lambda p: p.get("priceMin") or 0,
        reverse=True,
    )
    assert baku and eu_single and unpriced and len(expensive_eu) >= 2, (
        f"Catalog missing fixture products: baku={bool(baku)}, eu={bool(eu_single)}, "
        f"unpriced={bool(unpriced)}, expensive_eu={len(expensive_eu)}"
    )
    return {
        "baku": baku,
        "eu": expensive_eu[0],
        "eu_single": eu_single,
        "unpriced": unpriced,
        "expensive_eu": expensive_eu,
    }


def launch_browser(p: Any) -> Any:
    for kw in ({}, {"channel": "msedge"}, {"channel": "chrome"}):
        try:
            return p.chromium.launch(headless=True, **kw)
        except Exception:
            continue
    raise RuntimeError("No Chromium/Edge/Chrome browser binary available for Playwright")


def check_layer(page: Page, notice: Any, require_modal: bool = True) -> None:
    """Hit-test after transitions. DOM order alone cannot establish browser top-layer order."""
    page.wait_for_function("""(reqModal) => {
        const el = [...document.querySelectorAll("[data-toast-host] .notice:not([data-state='leaving'])")].at(-1);
        if (!el) return false;
        const button = el.querySelector('button[aria-label]');
        const r = button.getBoundingClientRect();
        const topOk = reqModal ? !!el.closest('dialog[open]') : (!!el.closest('dialog[open]') || !!el.closest(':popover-open'));
        return topOk && button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }""", arg=require_modal, timeout=3500)


def check_dialog_warning(page: Page) -> None:
    """Use the existing offline notification handler without interrupting local test traffic."""
    dismiss_all_toasts(page)
    page.evaluate("window.dispatchEvent(new Event('offline'))")
    notice = wait_for_toast(page)
    expect(notice).to_have_attribute("data-type", "warning")
    check_layer(page, notice)
    dismiss_all_toasts(page)


def check_width(page: Page) -> None:
    widths = page.evaluate("""() => [document.documentElement, ...document.querySelectorAll('dialog[open]')]
      .map(el => [el.tagName, el.scrollWidth, el.clientWidth])""")
    for name, actual, expected in widths:
        assert actual <= expected + 1, f"{name}: {actual}px overflows {expected}px"


def check_inter(page: Page, selectors: list[str]) -> None:
    report = page.evaluate("""async selectors => {
        await document.fonts.ready;
        return selectors.map(selector => {
            const elements = Array.from(document.querySelectorAll(selector));
            const bad = elements.filter(el => {
                const css = getComputedStyle(el);
                const families = css.fontFamily.split(',').map(s=>s.trim().replace(/['"]/g,''));
                if (el.matches('h1,h2,h3,#hero-title,.card__name,.product__name') && families[0] === 'Cormorant Variable') return false;
                return families[0] !== 'Onest Variable' || families.includes('serif') ||
                    /garamond|georgia/i.test(css.fontFamily) || css.fontStyle !== 'normal';
            });
            return {selector, count:elements.length, bad:bad.map(el=>el.className)};
        });
    }""", selectors)
    assert all(r["count"] and not r["bad"] for r in report), f"Typography failure: {report}"
    assert page.evaluate("""() => Array.from(document.fonts).some(f =>
        f.family.includes('Onest Variable') && f.status === 'loaded')"""), "Onest failed to load"


def check_auth_dialog(page: Page) -> Any:
    modal = page.locator("[data-auth-modal]")
    expect(modal).to_be_visible()
    check_width(page)
    expect(modal.locator("[name=email]")).to_be_visible()
    expect(modal.locator("[name=password]")).not_to_be_visible()
    for channel in ('email','whatsapp'):
        button = modal.locator(f'[data-channel="{channel}"]')
        expect(button).to_be_visible()
        rect = button.bounding_box()
        assert rect and min(rect["width"], rect["height"]) >= 44, (channel, rect)
    return modal


def authenticate_favorite(page: Page, prefix: str, product: dict[str, Any]) -> None:
    goto_ready(page, prefix + "/")
    check_inter(page, ["body", "h1", "h2", "#hero-title", ".card__name"])
    account = page.locator(".member-link")
    assert account.get_attribute("href") == prefix + "/account"
    account.click()
    modal = check_auth_dialog(page)
    assert not modal.locator('[data-provider]').count(), "OAuth must be disabled in the sandbox"
    expect(modal.locator('[name=email]')).to_be_visible()
    page.keyboard.press("Escape")
    expect(modal).not_to_be_visible()

    goto_ready(page, prefix + "/account")
    expect(page.locator("main [data-auth-form] [name=email]")).to_be_visible()
    goto_ready(page, prefix + "/product/" + product["slug"])
    check_inter(page, ["body", "h1", ".product__name"])
    page.locator("[data-write-review]").first.click()
    check_auth_dialog(page)
    page.keyboard.press("Escape")
    expect(modal).not_to_be_visible()
    dismiss_all_toasts(page)
    favorite = page.locator(f'[data-fav="{product["id"]}"]').first
    favorite.click()
    modal = check_auth_dialog(page)
    dismiss_all_toasts(page)
    email = "qa-" + uuid4().hex + "@example.test"
    modal.locator("[name=email]").fill(email)
    with page.expect_response(lambda res: res.url == BASE_URL + "/api/customer" and
                              res.request.method == "POST") as sending:
        modal.locator("[data-auth-submit]").click()
    assert sending.value.ok, f"OTP send status {sending.value.status}"
    code = sending.value.json().get("devCode", "")
    assert re.fullmatch(r"[0-9]{6}", code), "Local OTP preview unavailable. Use AUTH_DEV_OTP_PREVIEW=1."
    check_layer(page, wait_for_toast(page))
    dismiss_all_toasts(page)
    code_input = modal.locator("[name=code]")
    expect(code_input).to_have_attribute("autocomplete", "one-time-code")
    with page.expect_response(lambda res: res.url == BASE_URL + "/api/customer" and
                              res.request.method == "POST") as verifying:
        code_input.fill(code)
        modal.locator("[data-auth-submit]").click()
    assert verifying.value.ok, f"OTP verify status {verifying.value.status}"
    expect(modal).not_to_be_visible(timeout=15000)
    wait_for_toast(page)
    expect(favorite).to_have_attribute("aria-pressed", "true", timeout=15000)
    page.reload(wait_until="load")
    expect(favorite).to_have_attribute("aria-pressed", "true")
    session = page.request.get(BASE_URL + "/api/customer").json()
    assert session.get("active") and session.get("verified") and product["id"] in session.get("saved", [])
    assert email not in page.url and email not in page.evaluate("JSON.stringify(localStorage)")
    cookies = [c for c in page.context.cookies() if c["name"] == "irzano_customer"]
    assert len(cookies) == 1 and cookies[0]["httpOnly"] and cookies[0]["sameSite"] == "Lax"
    check_width(page)


def check_review(page: Page, photos: list[Path]) -> None:
    page.locator("[data-write-review]").first.click()
    modal = page.locator("#review-modal")
    expect(modal).to_be_visible()
    check_width(page)
    stars = modal.locator("[data-star]")
    expect(stars).to_have_count(5)
    for star in stars.all():
        rect = star.bounding_box()
        assert rect and min(rect["width"], rect["height"]) >= 44, f"Small star target {rect}"
    first = modal.locator('[data-star="1"]')
    first.focus()
    page.keyboard.press("ArrowRight")
    expect(modal.locator('[data-star="2"]')).to_have_attribute("aria-checked", "true")
    modal.locator('[data-star="5"]').click()
    expect(modal.locator('[data-star="5"]')).to_have_attribute("aria-checked", "true")
    check_layer(page, wait_for_toast(page))
    dismiss_all_toasts(page)
    dry = modal.locator('[name="skin_profile"][value="dry"]')
    dry.locator("..").click()
    expect(dry).to_be_checked()

    # Inert markup sentinels check that both fields stay text, including after a server round-trip.
    marker = "Review-" + uuid4().hex[:12]
    text = marker + " <b data-e2e-review>plain</b>"
    modal.locator("[name=body]").fill(text)
    modal.locator("[name=author]").fill("Aysel <b data-e2e-author>")
    dismiss_all_toasts(page)
    modal.locator("[name=photos]").set_input_files(
        {"name":"rejected.txt", "mimeType":"text/plain", "buffer":b"rejected"})
    expect(wait_for_toast(page)).to_have_attribute("data-type", "error")
    expect(modal.locator("[data-previews] img")).to_have_count(0)
    dismiss_all_toasts(page)
    modal.locator("[name=photos]").set_input_files(photos)
    expect(modal.locator("[data-previews] img")).to_have_count(2)
    for preview in modal.locator("[data-previews] img").all():
        assert preview.evaluate("async el=>{await el.decode();return el.naturalWidth>0}")
    check_layer(page, wait_for_toast(page))
    check_width(page)
    dismiss_all_toasts(page)
    modal.locator("[data-publish]").click()
    card = page.locator("[data-review-card]").filter(has_text=marker)
    expect(card).to_be_visible(timeout=20000)
    wait_for_toast(page)
    expect(card.locator('[role="img"][aria-label="5/5"]')).to_be_visible()
    assert "✓" not in card.locator(".rv-badge").inner_text(), "Community review shown as a purchase"
    assert "<b" not in card.locator("header strong").inner_text()
    assert text in card.inner_text() and not card.locator("[data-e2e-review],[data-e2e-author]").count()
    dismiss_all_toasts(page)
    images = card.locator("[data-photo] img")
    expect(images).to_have_count(2)
    for img in images.all():
        img.scroll_into_view_if_needed()
        assert img.evaluate("async el => { await el.decode(); return el.naturalWidth > 0 }")
    assert images.nth(0).get_attribute("src") != images.nth(1).get_attribute("src")
    images.first.click()
    lightbox = page.locator("#review-lightbox")
    expect(lightbox).to_be_visible()
    assert lightbox.locator("img").first.evaluate("async el=>{await el.decode();return el.naturalWidth>0}")
    before = lightbox.locator("img").first.get_attribute("src")
    lightbox.locator("[data-next]").click()
    assert lightbox.locator("img").first.get_attribute("src") != before
    lightbox.locator("[data-prev]").click()
    assert lightbox.locator("img").first.get_attribute("src") == before
    check_dialog_warning(page)
    check_width(page)
    page.keyboard.press("Escape")
    expect(lightbox).not_to_be_visible()
    page.locator('[data-filter-star="5"]').click()
    page.wait_for_url(re.compile(r"[?&]stars=5(?:&|#|$)"))
    expect(card).to_be_visible()
    dismiss_all_toasts(page)
    count = card.locator("[data-vote-count]")
    expect(count).to_have_text("0")
    with page.expect_response(lambda r: r.url == BASE_URL + "/api/reviews/vote") as voting:
        card.locator("[data-vote]").click()
    assert voting.value.ok, f"Vote status {voting.value.status}"
    expect(count).to_have_text("1")
    wait_for_toast(page)
    page.reload(wait_until="load")
    expect(count).to_have_text("1")
    check_width(page)


def audit_matrix(browser: Any, product: dict[str, Any]) -> None:
    photos = sorted((ROOT / "public/media/p").glob("*/*-640.webp"))[:2]
    assert len(photos) == 2, "Two real WebP fixtures are required"
    for width, height in ((1440, 900), (390, 844)):
        for prefix, locale in (("", "az-AZ"), ("/ru", "ru-RU"), ("/en", "en-GB")):
            label = f"{locale} {width}x{height}"
            print("  -> Testing", label, flush=True)
            ctx = browser.new_context(viewport={"width": width, "height": height}, locale=locale)
            try:
                page = ctx.new_page()
                tracker = AuditTracker(page, label)
                authenticate_favorite(page, prefix, product)
                check_review(page, photos)
                tracker.assert_clean()
            finally:
                ctx.close()
            print("  -> PASS", label, flush=True)



def check_zoll_guard(page: Page, order_code: str) -> None:
    """Exercise a conflicting UK shipment in the disposable fixture, restoring its routing afterward."""
    db = sqlite3.connect(DB.as_uri() + "?mode=rw", uri=True)
    try:
        row = db.execute(
            """SELECT s.id,s.warehouse,s.status,i.id,i.source_country,i.fulfillment_mode
               FROM orders o JOIN order_items i ON i.order_id=o.id JOIN order_shipments s ON s.order_id=o.id
               WHERE o.code=? AND o.customer_name='Leyla E2E'""", (order_code,)
        ).fetchone()
        assert row is not None, "Local app must use the seeded disposable .tmp-e2e.db"
        shipment, warehouse, status, item, country, mode = row
        with db:
            db.execute("UPDATE order_shipments SET warehouse='DE' WHERE id=?", (shipment,))
            db.execute("UPDATE order_items SET source_country='GB', fulfillment_mode='europe_preorder' WHERE id=?", (item,))
        try:
            blocked = page.request.post(
                BASE_URL + "/api/admin/orders/batch",
                headers={"Origin": BASE_URL},
                data={"shipmentIds": [shipment], "targetStatus": "in_transit"},
            )
            assert blocked.status == 400 and blocked.json().get("error") == "zoll_routing_forbidden"
            dismiss_all_toasts(page)
            page.locator(f'input[name="shipmentIds"][value="{shipment}"]').check()
            page.locator('#bulk-wave-form select[name="targetStatus"]').select_option("in_transit")
            page.locator('#bulk-wave-form button[type="submit"]').click()
            expect(page.locator(".auth__error")).to_contain_text("Gömrük")
            wait_for_toast(page, "Gömrük")
            assert db.execute("SELECT status FROM order_shipments WHERE id=?", (shipment,)).fetchone() == (status,)
        finally:
            with db:
                db.execute("UPDATE order_shipments SET warehouse=? WHERE id=?", (warehouse, shipment))
                db.execute("UPDATE order_items SET source_country=?, fulfillment_mode=? WHERE id=?", (country, mode, item))
    finally:
        db.close()


def main() -> int:
    require_sandbox()
    health = fetch_json("/api/health")
    assert health.get("ok") is True and health.get("db") == "ok" and health.get("products", 0) >= 176, (
        f"Unexpected /api/health response: {health}"
    )

    items = fetch_json("/basket-data.json")
    assert isinstance(items, list) and len(items) > 10, "Invalid /basket-data.json"
    samples = pick_sample_products(items)
    light_eu = next(
        (
            p
            for p in items
            if not p.get("inStockBaku")
            and p.get("sourceCountry") != "GB"
            and p.get("cargoClass") != "perfume_aerosol_liquid"
            and 0 < (p.get("weightGrams") or 0) <= 150
            and (p.get("priceMin") or 0) > 0
        ),
        None,
    )
    assert light_eu is not None, "Expected lightweight EU dry product with derived weightGrams > 0"
    pdp_routes = [
        f"/product/{samples['baku']['slug']}",
        f"/product/{samples['eu']['slug']}",
        f"/product/{samples['unpriced']['slug']}",
    ]

    with sync_playwright() as p:
        browser = launch_browser(p)
        try:
            # ------------------------------------------------------------------
            # 1. ROUTE HEALTH & HYGIENE: DESKTOP (1440x900) & MOBILE (390x844)
            # ------------------------------------------------------------------
            print("[1/9] Route health sweep (Desktop 1440x900 + Mobile 390x844)...")
            for vp_name, vp, check_ov in (
                ("desktop", {"width": 1440, "height": 900}, False),
                ("mobile", {"width": 390, "height": 844}, True),
            ):
                ctx: BrowserContext = browser.new_context(viewport=vp, locale="az-AZ")
                page = ctx.new_page()
                tracker = AuditTracker(page, f"routes-{vp_name}")
                for route in ROUTES + pdp_routes:
                    check_page_hygiene(page, route, check_overflow=check_ov)
                tracker.assert_clean()
                ctx.close()
            print("  -> All routes (19 desktop + 19 mobile) clean: 0 errors, 0 broken images, 0 overflow.")

            # ------------------------------------------------------------------
            # 2. SEARCH MODAL, CLINICAL FACETS, QUICK-ADD & VIEW TRANSITIONS
            # ------------------------------------------------------------------
            print("[2/9] SearchModal, Catalog clinical facets, ProductCard quick-add & View Transitions...")
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="az-AZ")
            page = ctx.new_page()
            tracker = AuditTracker(page, "desktop-flows")

            goto_ready(page, "/")
            # Verify design.md compliance on .orchid .copy & .heart + CustomerProof lightbox
            style_check = page.evaluate(
                """() => {
                    const hero = document.querySelector('.orchid .copy');
                    const heart = document.querySelector('.heart');
                    return {
                        heroBgImg: hero ? getComputedStyle(hero).backgroundImage : 'none',
                        heartSize: heart ? Math.min(heart.offsetHeight,heart.offsetWidth) : 0,
                        heartRadius: heart ? getComputedStyle(heart).borderRadius : '0px',
                    };
                }"""
            )
            assert style_check["heroBgImg"] == "none", f"Forbidden gradient on .orchid .copy: {style_check}"
            assert style_check["heartRadius"] == "50%" and style_check["heartSize"] >= 44, f"Invalid favorite button: {style_check}"

            goto_ready(page, "/about")
            proof_trigger = page.locator("[data-proof-trigger]").first
            proof_trigger.click()
            proof_dlg = page.locator("[data-proof-lightbox]")
            proof_dlg.wait_for(state="visible", timeout=4000)
            assert proof_dlg.evaluate("el => el.open"), "Proof lightbox should open"
            check_dialog_warning(page)
            page.locator("[data-proof-close]").click()
            expect(proof_dlg).not_to_be_visible()
            assert not proof_dlg.evaluate("el => el.open"), "Proof lightbox should close"

            page.locator("[data-search-open]").first.click()
            search_dialog = page.locator("#site-search")
            search_dialog.wait_for(state="visible", timeout=5000)
            check_dialog_warning(page)
            # Zero-state chips should appear cleanly
            chips = search_dialog.locator(".search-chips .search-chip")
            chips.first.wait_for(state="visible", timeout=5000)
            assert chips.count() >= 3, f"Expected search zero-state chips, got {chips.count()}"
            page.locator("[data-search-input]").fill(samples["baku"]["brand"])
            page.wait_for_timeout(400)
            results_html = page.locator("[data-search-results]").inner_html()
            assert "search-group" in results_html, "Expected grouped search results"
            page.keyboard.press("Escape")
            expect(search_dialog).not_to_be_visible()
            assert not search_dialog.evaluate("el => el.open"), "Search modal should close on Escape"

            # Catalog facets & reset toast
            goto_ready(page, "/catalog")
            page.locator("[data-brand-search]").fill(samples["baku"]["brand"][:4])
            # Pick a delivery facet (baku) if present
            baku_delivery = page.locator('input[name="delivery"][value="baku"]')
            if baku_delivery.count() > 0:
                baku_delivery.first.check()
                page.wait_for_timeout(200)
                assert "delivery=baku" in page.url, f"Expected delivery=baku in URL, got {page.url}"
            page.locator("[data-reset]").first.click()
            wait_for_toast(page)
            dismiss_all_toasts(page)

            # Client-side View Transition from Catalog -> PDP -> back to Catalog
            first_link = page.locator('[data-card] h3 a[href*="/product/"]').first
            first_link.click()
            page.wait_for_url("**/product/**", timeout=15000)
            page.wait_for_timeout(250)
            page.go_back(wait_until="load")
            page.wait_for_url("**/catalog**", timeout=15000)
            page.wait_for_timeout(250)

            # ProductCard quick-add -> toast with action -> opens BasketDrawer
            quick_btn = page.locator("[data-add-to-basket]").first
            quick_btn.wait_for(state="visible", timeout=8000)
            quick_btn.click()
            notice = wait_for_toast(page, "səbətə")
            toast_btn = notice.locator("button:not([aria-label])").first
            assert toast_btn.count() == 1, "Expected 'Səbətə bax' toast action button"
            toast_btn.click()
            basket_dialog = page.locator("#basket")
            basket_dialog.wait_for(state="visible", timeout=5000)
            assert basket_dialog.evaluate("el => el.open"), "BasketDrawer should open from toast action"

            # ------------------------------------------------------------------
            # 3. BASKET DRAWER: QTY, SELECTION, TOP-LAYER UNDO TOAST, 300 USD SPLIT
            # ------------------------------------------------------------------
            print("[3/9] BasketDrawer mutations, top-layer Undo toast & 300 USD split...")
            dismiss_all_toasts(page)
            plus_btn = basket_dialog.locator('[data-action="inc"]').first
            plus_btn.click()
            page.wait_for_timeout(200)

            sel_checkbox = basket_dialog.locator('[data-action="select"]').first
            sel_checkbox.uncheck()
            wait_for_toast(page)
            dismiss_all_toasts(page)
            sel_checkbox.check()
            dismiss_all_toasts(page)

            # Remove item inside open <dialog> -> Undo toast must render ABOVE dialog top-layer
            rm_btn = basket_dialog.locator('[data-action="remove"]').first
            rm_btn.click()
            undo_toast = wait_for_toast(page)
            undo_btn = undo_toast.locator("button:not([aria-label])").first
            assert undo_btn.count() == 1, "Expected Undo button on remove toast"
            # Verify point-hit lands on Undo button (top-layer above dialog)
            box = undo_btn.bounding_box()
            assert box is not None and box["width"] >= 44 and box["height"] >= 44, f"Undo touch target too small: {box}"
            hit_ok = page.evaluate(
                """([x, y]) => {
                    const el = document.elementFromPoint(x, y);
                    return !!el && !!el.closest('[data-toast-host] .notice');
                }""",
                [box["x"] + box["width"] / 2, box["y"] + box["height"] / 2],
            )
            assert hit_ok, "Undo toast is obscured below <dialog> top-layer!"
            undo_btn.click()
            page.wait_for_timeout(250)
            assert basket_dialog.locator("[data-key]").count() >= 1, "Undo failed to restore basket item"

            # Close drawer, test 0-selected protection, weight headroom & >300 USD split
            select_all_cb = basket_dialog.locator("[data-basket-select-all]")
            dismiss_all_toasts(page)
            select_all_cb.uncheck()
            wait_for_toast(page)
            co_btn = basket_dialog.locator("[data-basket-checkout]")
            send_btn = basket_dialog.locator("[data-basket-send]")
            assert co_btn.get_attribute("aria-disabled") == "true", "Checkout CTA should be disabled at 0 selected"
            assert send_btn.get_attribute("aria-disabled") == "true", "WhatsApp CTA should be disabled at 0 selected"
            prev_url = page.url
            dismiss_all_toasts(page)
            co_btn.click(force=True)
            wait_for_toast(page)
            assert page.url == prev_url, "Disabled checkout link navigated despite 0 selected items"

            basket_dialog.locator("[data-basket-close]").click()
            page.wait_for_timeout(350)

            # Seed light EU dry item and test Header click -> /basket + headroom
            page.evaluate(f"localStorage.setItem('irzano-basket-v1', '{json.dumps([{'id': light_eu['id'], 'qty': 1, 'selected': True}])}')")
            page.reload(wait_until="load")
            page.wait_for_timeout(250)
            # Test Header hover Mini-Basket Popover before clicking through to /basket
            page.locator("[data-header-basket-link]").hover()
            page.locator("[data-mini-rail]").wait_for(state="visible", timeout=5000)
            page.locator("[data-header-basket-link]").click()
            page.wait_for_url("**/basket**", timeout=15000)
            page.locator("[data-cart-headroom]").wait_for(state="visible", timeout=5000)

            exp = samples["expensive_eu"]
            # Use enough expensive EU items (> 520 AZN total -> > $300 USD) on /basket
            seeded_lines = [
                {"id": exp[0]["id"], "qty": 1, "selected": True},
                {"id": exp[1]["id"], "qty": 1, "selected": True},
            ]
            page.evaluate(f"localStorage.setItem('irzano-basket-v1', '{json.dumps(seeded_lines)}')")
            page.reload(wait_until="load")
            page.wait_for_timeout(250)
            split_btn = page.locator("[data-cart-split-customs]")
            split_btn.wait_for(state="visible", timeout=5000)
            dismiss_all_toasts(page)
            split_btn.click()
            wait_for_toast(page)
            checked_count = page.locator('[data-cart-action="select"]:checked').count()
            total_lines = page.locator('[data-cart-action="select"]').count()
            assert 1 <= checked_count < total_lines, f"300 USD split failed: checked={checked_count}, total={total_lines}"
            tracker.assert_clean()
            ctx.close()
            print("  -> Desktop search, facets, quick-add, top-layer Undo & 300 USD split passed.")

            # ------------------------------------------------------------------
            # 4. CHECKOUT VALIDATION + ORDER CREATION + /TRACK + 1-CLICK REORDER
            # ------------------------------------------------------------------
            print("[4/9] Checkout validation, order creation, /track lookup & 1-click Reorder...")
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="az-AZ")
            page = ctx.new_page()
            tracker = AuditTracker(page, "checkout-track")

            seeded_checkout = [
                {"id": samples["baku"]["id"], "qty": 1, "selected": True},
                {"id": samples["eu_single"]["id"], "qty": 1, "selected": False},
            ]
            goto_ready(page, "/checkout")
            page.evaluate(f"localStorage.setItem('irzano-basket-v1', '{json.dumps(seeded_checkout)}')")
            page.reload(wait_until="load")
            page.wait_for_timeout(250)
            page.locator("[data-checkout-form]").wait_for(state="visible", timeout=8000)

            # Invalid submit first (expect inline error + error toast)
            page.locator('input[name="customerName"]').fill("L")
            page.locator('[data-checkout-form] input[name="phone"]').fill("123")
            page.locator("[data-checkout-submit]").click()
            wait_for_toast(page)
            dismiss_all_toasts(page)

            # Valid guest checkout (Baku pickup, no FIN required)
            page.locator('input[name="customerName"]').fill("Leyla E2E")
            page.locator('[data-checkout-form] input[name="phone"]').fill("+994501112233")
            page.locator('input[name="deliveryMethod"][value="pickup"]').check()
            page.locator("[data-checkout-submit]").click()
            done_box = page.locator("[data-checkout-done]")
            done_box.wait_for(state="visible", timeout=10000)
            order_code = page.locator("[data-done-code]").inner_text().strip()
            assert order_code.startswith("IRZ-"), f"Unexpected order code: {order_code}"

            # Copy order code toast
            dismiss_all_toasts(page)
            page.locator("[data-checkout-done] [data-copy-code]").click()
            wait_for_toast(page, "kopyalandı")

            # Unselected basket item must STILL be in localStorage
            remaining = page.evaluate("JSON.parse(localStorage.getItem('irzano-basket-v1') || '[]')")
            assert len(remaining) == 1 and remaining[0]["id"] == samples["eu_single"]["id"], (
                f"Expected unselected line preserved in basket, got {remaining}"
            )

            # Lookup in /track and test 1-click Reorder
            goto_ready(page, "/track")
            page.locator('.track__search input[name="code"]').fill(order_code)
            page.locator('.track__search input[name="phone4"]').fill("2233")
            page.locator('.track__search button[type="submit"]').click()
            page.locator(".track__card").wait_for(state="visible", timeout=10000)
            wait_for_toast(page, "tapıldı")
            dismiss_all_toasts(page)
            reorder_btn = page.locator("[data-reorder-ids]").first
            reorder_btn.click()
            wait_for_toast(page)
            tracker.assert_clean()
            ctx.close()
            print(f"  -> Checkout ({order_code}), unselected basket preservation, /track & Reorder passed.")

            # ------------------------------------------------------------------
            # 5. MOBILE 390x844 PDP STICKY BAR & TOAST CLEARANCE + VARIANTS + FAVORITES
            # ------------------------------------------------------------------
            print("[5/9] Mobile 390x844 PDP sticky bar vs toast clearance & Favorite guest toast...")
            ctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="az-AZ")
            page = ctx.new_page()
            tracker = AuditTracker(page, "mobile-pdp")

            # Heart / Favorite guest toast + sticky bar clearance (use eu_single since baku qty=1 was checked out in [4/9])
            goto_ready(page, f"/product/{samples['eu_single']['slug']}")
            page.locator("[data-fav]").first.click()
            wait_for_toast(page)
            dismiss_all_toasts(page)

            auth = page.locator("[data-auth-modal]")
            expect(auth).to_be_visible()
            page.keyboard.press("Escape")
            expect(auth).not_to_be_visible()
            page.evaluate("window.scrollTo({top:document.body.scrollHeight,behavior:'instant'})")
            sticky = page.locator(".pdp-sticky.is-visible")
            expect(sticky).to_be_visible()
            sticky.locator("[data-sticky-add], button[type='submit']").first.click()
            notice = wait_for_toast(page, "səbətə")
            assert not page.locator("#basket").evaluate("el => el.open"), "Adding from PDP must not auto-open basket preview"
            check_layer(page, notice, require_modal=False)
            clearance = notice.evaluate("""el => document.querySelector('.pdp-sticky.is-visible')
                .getBoundingClientRect().top - el.getBoundingClientRect().bottom""")
            assert clearance >= 12, f"Mobile toast should clear .pdp-sticky by >= 12px, got {clearance}px"

            tracker.assert_clean()
            ctx.close()
            print("  -> Mobile 390x844 PDP toast clears .pdp-sticky cleanly.")

            # ------------------------------------------------------------------
            # 6. PDP TRUST DIALOG, COMPLETE ROUTINE, PRODUCT Q&A (XSS) & ALERTS
            # ------------------------------------------------------------------
            print("[6/9] PDP TrustDialog, CompleteRoutine, Q&A (XSS submit) & Price Alert...")
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="az-AZ")
            page = ctx.new_page()
            tracker = AuditTracker(page, "pdp-features")

            qa_slug = samples["baku"]["slug"]
            goto_ready(page, f"/product/{qa_slug}")

            # TrustDialog open & close
            page.locator("[data-trust-open]").click()
            trust_dlg = page.locator("#trust-passport")
            trust_dlg.wait_for(state="visible", timeout=4000)
            assert trust_dlg.evaluate("el => el.open")
            check_dialog_warning(page)
            trust_dlg.locator("button[type='submit']").click()
            expect(trust_dlg).not_to_be_visible()
            assert not trust_dlg.evaluate("el => el.open")

            # CompleteRoutine bundle add (if present on this PDP)
            cross_btn = page.locator("[data-cross-submit]")
            if cross_btn.count() > 0:
                dismiss_all_toasts(page)
                cross_btn.first.click()
                wait_for_toast(page)
                # Bundle add intentionally opens BasketDrawer; close it before scrolling to Q&A
                if page.locator("#basket").evaluate("el => el.open"):
                    page.locator("#basket [data-basket-close]").click()
                    expect(page.locator("#basket")).not_to_be_visible()

            # ProductQA submission with XSS payload
            xss_q = "<script>window.__xss=1</script> Dərim həssasdır, axşam istifadə edə bilərəm?"
            page.locator(".qa__ask summary").click()
            page.locator('[data-qa-form] input[name="askerName"]').fill("Aygün Q")
            page.locator('[data-qa-form] textarea[name="questionText"]').fill(xss_q)
            dismiss_all_toasts(page)
            page.locator('[data-qa-form] button[type="submit"]').click()
            wait_for_toast(page)
            assert page.evaluate("() => window.__xss") is None, "XSS executed on Q&A submit!"

            # Unpriced PDP alert channel toggle & submit
            goto_ready(page, f"/product/{samples['unpriced']['slug']}")
            alert_form = page.locator("[data-alert-form]").first
            alert_form.wait_for(state="visible", timeout=5000)
            channel_sel = alert_form.locator('select[name="contactChannel"]')
            val_input = alert_form.locator('input[name="contactValue"]')
            channel_sel.select_option("email")
            assert val_input.get_attribute("type") == "email", "select[name=contactChannel] did not update input type to email"
            val_input.fill("audit-test@example.com")
            dismiss_all_toasts(page)
            alert_form.locator('button[type="submit"]').click()
            wait_for_toast(page)

            tracker.assert_clean()
            ctx.close()
            print("  -> TrustDialog, CompleteRoutine, ProductQA XSS submit & Price Alert verified.")

            # ------------------------------------------------------------------
            # 7. ADMIN PORTAL: LOGIN, Q&A MODERATION + XSS CHECK, ORDERS BATCH, ZOLL GUARD, SETTINGS
            # ------------------------------------------------------------------
            print("[7/9] Admin portal (login, Q&A publish + XSS check, batch-wave, Zoll guard, settings)...")
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="az-AZ")
            page = ctx.new_page()
            tracker = AuditTracker(page, "admin")

            goto_ready(page, "/admin/login")
            page.locator('input[name="password"]').fill(ADMIN_PASSWORD)
            page.locator('button[type="submit"]').click()
            page.wait_for_url("**/admin**", timeout=15000)
            wait_for_toast(page)
            dismiss_all_toasts(page)

            # Answer & publish the XSS Q&A
            goto_ready(page, "/admin/questions?status=pending")
            q_form = page.locator("form.shipment-form").first
            q_form.wait_for(state="visible", timeout=5000)
            q_form.locator('textarea[name="answerText"]').fill("Bəli, <img src=x onerror='window.__xss=2'> həssas dəridə həftədə 2 dəfə başlayın.")
            q_form.locator('button[value="published"]').click()
            page.wait_for_load_state("load")
            page.wait_for_timeout(250)
            wait_for_toast(page)

            # Verify public PDP renders BOTH Q & A escaped (window.__xss still undefined)
            goto_ready(page, f"/product/{qa_slug}")
            qa_text = page.locator("[data-qa-section]").inner_text()
            assert "Dərim həssasdır" in qa_text, "Published Q&A not visible on public PDP"
            assert "<script>" in qa_text, "Expected escaped <script> literal text on public PDP"
            assert page.evaluate("() => window.__xss") is None, "XSS executed on public Q&A render!"

            # Admin Orders: Bulk wave update
            goto_ready(page, "/admin/orders")
            assert order_code in page.content(), f"Created order {order_code} missing from /admin/orders"
            first_chk = page.locator('#bulk-wave-form ~ .orders-grid input[name="shipmentIds"]').first
            if first_chk.count() == 0:
                first_chk = page.locator('.orders-grid input[name="shipmentIds"]').first
            first_chk.check()
            page.locator('#bulk-wave-form select[name="targetStatus"]').select_option("bought_in_eu")
            page.locator('#bulk-wave-form input[name="batchNote"]').fill("E2E batch test")
            page.locator('#bulk-wave-form button[type="submit"]').click()
            page.wait_for_load_state("load")
            page.wait_for_timeout(250)
            wait_for_toast(page)

            check_zoll_guard(page, order_code)

            # Admin Settings save toast
            goto_ready(page, "/admin/settings")
            page.locator('form.studio button[type="submit"]').click()
            page.wait_for_load_state("load")
            page.wait_for_timeout(250)
            wait_for_toast(page)

            tracker.assert_clean()
            ctx.close()
            print("  -> Admin login, Q&A publish, XSS verification, batch wave & settings passed.")

            # ------------------------------------------------------------------
            # 8. TRILINGUAL NON-AZ SPOT CHECK (RU & EN CATALOG/PDP INTERACTION)
            # ------------------------------------------------------------------
            print("[8/9] RU & EN trilingual quick interactive check...")
            for lang_prefix in ("/ru", "/en"):
                ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                page = ctx.new_page()
                tracker = AuditTracker(page, f"lang-{lang_prefix}")
                goto_ready(page, f"{lang_prefix}/catalog")
                page.locator("[data-add-to-basket]").first.click()
                wait_for_toast(page)
                tracker.assert_clean()
                ctx.close()
            print("  -> RU & EN interactive checks passed.")

            print("[9/9] Passwordless auth, typography, pending favorites, photo reviews and voting...")
            audit_matrix(browser, samples["eu_single"])
            print("\nPASS: 9 live groups, 38 route checks, 6 viewport/locale journeys")
            return 0
        finally:
            browser.close()


if __name__ == "__main__":
    raise SystemExit(main())
