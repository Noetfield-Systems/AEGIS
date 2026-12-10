"""Read-only deployed AEGIS customer journey. No submission, login or customer data."""
import hashlib
import json
import os
import time
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"artifacts"/"deployed-public-evidence"
OUT.mkdir(parents=True,exist_ok=True)
EXPECTED=json.loads((ROOT/"public"/"product-evidence.json").read_text())
ORIGIN="https://aegis.noetfield.com"
assert EXPECTED["canonical_origin"]==ORIGIN
receipt={"schema":"aegis.public-experience-observation.v1",
         "expected_source_sha":os.environ.get("GITHUB_SHA"),"origin":ORIGIN,
         "private_access_attempted":False,"customer_submission_attempted":False,
         "independent_artistic_approval":False,"deployed_commit_verified":False,
         "http_assets":[],"browser_journeys":[],"state":"UNCONFIRMED"}
try:
    with sync_playwright() as p:
        request=p.request.new_context(timeout=12000,ignore_https_errors=False)
        live=None
        for attempt in range(8):
            try:
                res=request.get(ORIGIN+"/product-evidence.json",max_redirects=0)
                if res.status==200 and res.json()==EXPECTED:
                    live=res.json()
                    break
            except Exception:
                pass
            if attempt<7:
                time.sleep(8)
        assert live is not None,"Public canonical manifest missing or different from source"
        receipt["manifest_matches_source"]=True
        proof=request.get(ORIGIN+live["proof_package"]["path"],max_redirects=0)
        expected_proof=json.loads((ROOT/"public"/"technical-evidence-v1.json").read_text())
        assert proof.status==200 and proof.json()==expected_proof,"Technical evidence differs from source"
        receipt["technical_evidence_matches_source"]=True
        assert live["private_evidence_included"] is False
        assert live["independent_validation_claimed"] is False
        for a in live["assets"]:
            path=a["path"]
            assert path.startswith("/") and not path.startswith("//")
            u=urlsplit(ORIGIN+path)
            assert u.netloc=="aegis.noetfield.com" and u.scheme=="https"
            res=request.get(ORIGIN+path.split("#")[0],max_redirects=0)
            assert res.status==200,a["id"]+" HTTP "+str(res.status)
            assert not res.headers.get("set-cookie"),a["id"]+" unexpected session cookie"
            raw=res.body()
            assert raw,a["id"]+" empty asset"
            receipt["http_assets"].append({"id":a["id"],"status":res.status,
                  "sha256":hashlib.sha256(raw).hexdigest()})
        browser=p.chromium.launch(headless=True)
        for width,height in [(1440,900),(390,844)]:
            ctx=browser.new_context(viewport={"width":width,"height":height},accept_downloads=True)
            page=ctx.new_page()
            errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)[:200]))
            for lang,route in [("en","/commercial"),("fr","/commercial/fr")]:
                response=page.goto(ORIGIN+route,wait_until="domcontentloaded",timeout=20000)
                assert response and response.status==200
                section=page.locator("#design-partner")
                section.scroll_into_view_if_needed()
                report=section.locator('a[href^="/api/public/workbench-report"]')
                assert report.is_visible()
                assert ("lang="+lang) in report.get_attribute("href")
                assert section.locator('a[href="/product-evidence.json"]').is_visible()
                assert section.locator('a[href^="mailto:"]').is_visible()
                research=page.locator('#research-program')
                assert research.is_visible()
                assert page.locator('#dossier-checkout').count()==0
                assert page.locator('a[href^="https://buy.stripe.com/"]').count()==0
                assert page.locator('#technical-proof a[href="/technical-evidence-v1.json"]').is_visible()
                checkout=page.locator('#dossier-checkout')
                assert checkout.is_visible()
                assert checkout.get_attribute('href')=='https://buy.stripe.com/3cIeVebPq95W9Cy0UA1Nu0o'
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+3"),"horizontal overflow"
                page.screenshot(path=OUT/f"commercial-{lang}-{width}.png")
                with page.expect_download(timeout=20000) as pending:
                    report.click()
                download=pending.value
                assert download.failure() is None
                assert download.suggested_filename==f"aegis-synthetic-workbench-{lang}.html"
                raw=Path(download.path()).read_bytes()
                expected=next(a["sha256"] for a in receipt["http_assets"] if a["id"]=="sample-report-"+lang)
                assert hashlib.sha256(raw).hexdigest()==expected,"Downloaded report differs from public readback"
                receipt["browser_journeys"].append({"locale":lang,"width":width,
                    "report_download_observed":True,"report_sha256":expected,"commercial_ctas_visible":True,
                    "booking_submission_verified":False,"dossier_checkout_link_verified":False,"research_only_verified":True,"technical_proof_link_verified":True})
            page.goto(ORIGIN+"/tour",wait_until="domcontentloaded",timeout=20000)
            page.locator('#stat-findings').wait_for(state="visible",timeout=15000)
            if width<900:
                page.locator('#menu-button').click()
                assert page.locator('#menu-button').get_attribute('aria-expanded')=='true'
            page.locator('[data-view="evaluation"]').click()
            if width<900:
                assert page.locator('#menu-button').get_attribute('aria-expanded')=='false'
            assert page.locator('[data-screen="evaluation"]').evaluate("(e)=>e.classList.contains('active')")
            assert not errors,"Browser JavaScript errors"
            page.screenshot(path=OUT/f"tour-evaluation-{width}.png")
            receipt["browser_journeys"].append({"route":"/tour","width":width,"evaluation_navigation_observed":True})
            ctx.close()
        browser.close()
        receipt["state"]="PUBLIC_JOURNEYS_OBSERVED"
except Exception as exc:
    receipt["state"]="PUBLIC_JOURNEY_FAILURE"
    receipt["failure_type"]=type(exc).__name__
    receipt["failure"]=str(exc)[:500]
    raise
finally:
    (OUT/"receipt.json").write_text(json.dumps(receipt,indent=2)+"\n")
    print("AEGIS_DEPLOYED_PUBLIC_RECEIPT "+json.dumps(receipt,separators=(",",":")))
