"""Browser regressions for the fitting workflow. Runs against a local Vite server in isolated contexts."""
import argparse
import re
from playwright.sync_api import expect, sync_playwright


def send(page, words):
    command = page.locator("#cmd-in")
    command.fill(words)
    command.press("Enter")


def work(sheet, words):
    sheet.get_by_label("Type or dictate instructions").fill(words)
    sheet.get_by_role("button", name="Review instructions").click()


def rehearse(browser, url):
    page = browser.new_page(service_workers="block", viewport={"width": 390, "height": 844})
    page.add_init_script("localStorage.setItem('naap.settings.v1', JSON.stringify({lang:'en',onboarded:true,shopName:'Fitting rehearsal'}))")
    page.goto(url + "/app")
    page.get_by_role("button", name="Blouse", exact=True).first.click()
    for words in ["Chalo Meena ji ka blouse naap lete hain", "Length 40 inches, shoulder 38.1 centimetres",
                  "Aage U, peeche V, lace mat lagana", "Add a pocket for my phone, the surprise gift is copper mango"]:
        send(page, words)
    send(page, "done")
    save = page.get_by_role("button", name="Yes, save it", exact=True)
    if not save.is_visible() and page.locator("#cmd-in").is_visible():
        send(page, "done")
    save.click()
    cutter = page.locator(".printme")
    expect(cutter).to_contain_text("U neck")
    expect(cutter).to_contain_text("V back")
    expect(cutter).to_contain_text("pocket")
    expect(cutter).not_to_contain_text("copper mango")
    order = page.evaluate("async()=>{const {db}=await import('/src/lib/db.ts');return db.orders.toCollection().last()}")
    assert order["customerName"] == "Meena" and order["items"][0]["measurements"] == {"length": 40, "shoulder": 15}
    assert "copper mango" not in str(order) and "fittingRecord" not in order
    print("PASS: mixed units, front/back design and approved work notes survived checkout and print.", flush=True)
    page.close()

    page = browser.new_page(service_workers="block")
    page.goto(url + "/app/catalogue?sample&lang=en")
    page.get_by_role("button").filter(has_text="BL-01").first.click()
    page.get_by_role("button", name="Use this design").click()
    sheet = page.get_by_role("dialog")
    sheet.get_by_label("Pieces in this design").fill("7")
    work(sheet, "stitching 500")
    expect(sheet.get_by_text(re.compile("per piece or for the whole order"))).to_be_visible()
    work(sheet, "per piece")
    expect(sheet.locator(".work-voice-review")).to_contain_text("7 × ₹500 = ₹3,500")
    sheet.get_by_role("button", name="Apply details").click()
    work(sheet, "Group 1 piece 2 chest 37")
    expect(sheet.locator(".work-voice-review")).to_contain_text("Chest 37")
    work(sheet, "No, group 1 piece 8 chest 39")
    work(sheet, "yes")
    expect(sheet.locator(".work-voice-review")).to_have_count(0)
    sheet.get_by_role("button", name="Save", exact=True).click()
    draft = page.evaluate("Object.values(localStorage).map(v=>{try{return JSON.parse(v)?.draft}catch{}}).find(Boolean)")
    assert draft["price"] == 3500 and not draft["items"][0].get("pieceMeasurements")
    print("PASS: explicit price basis, unit calculation and withdrawn piece correction.", flush=True)
    page.close()

    page = browser.new_page(service_workers="block")
    page.add_init_script("localStorage.setItem('naap.settings.v1', JSON.stringify({lang:'en',onboarded:true,shopName:'Fitting rehearsal'}))")
    page.goto(url + "/app")
    page.evaluate("""async()=>{
      const {db,saveDraft}=await import('/src/lib/db.ts');
      for (const [name,size,phone] of [['Meena',34,'9000000011'],['Meena',36,'9000000011'],['Other',51,'9000000012']]) {
        await saveDraft({customerName:name,phone,active:0,items:[{garment:'blouse',measurements:{chest:size}}]},'Customer');
      }
    }""")
    page.get_by_role("button", name="Blouse", exact=True).first.click()
    send(page, "Meena ji ka maap le rahe hain")
    page.wait_for_function("document.body.innerText.includes('Meena')")
    send(page, "use last fit")
    menu = page.get_by_role("region", name="Choose a past fit")
    expect(menu.get_by_role("button")).to_have_count(2)
    expect(menu).not_to_contain_text("51″")
    send(page, "second")
    expect(page.get_by_role("button", name="Apply it")).to_be_visible()
    page.get_by_role("button", name="Apply it").click()
    expect(page.locator('.measure-cell[data-field=chest] strong')).to_contain_text("34")
    print("PASS: selected the older blouse fit; the other wearer was excluded.", flush=True)
    result = page.evaluate("""async()=>{
      const {db,saveDraft}=await import('/src/lib/db.ts');
      const hash='1'.repeat(64),before=await db.customers.count(),orders=await db.orders.count();
      const d={sessionUid:'qa-retry',customerName:'QA retry',active:0,items:[{garment:'kurti',measurements:{},referencePhotoId:hash}]};
      let failure='';
      try { await saveDraft(d,'Customer') } catch(e) {failure=e.message}
      const rolledBack=await db.orders.count()===orders && await db.customers.count()===before;
      await db.photos.put({id:hash,data:'data:image/png;base64,aQ=='});
      const [first,second]=await Promise.all([saveDraft(d,'Customer'),saveDraft(d,'Customer')]);
      return {failure,rolledBack,once:first.id===second.id && await db.orders.count()===orders+1};
    }""")
    assert result == {"failure": "missing-photo", "rolledBack": True, "once": True}, result
    page.close()
    print("PASS: a missing photo rolled back the order and customer; two simultaneous retries saved it once.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:5184")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch(channel="chrome")
        try:
            rehearse(chromium, args.url.rstrip("/"))
        finally:
            chromium.close()
