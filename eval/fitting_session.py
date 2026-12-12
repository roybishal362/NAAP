"""Rehearse a single microphone handoff, a consented instruction, photo limits and repeat-safe checkout."""
import argparse
import json
import os
import re
import base64
import struct
import tempfile
import zlib
from pathlib import Path

from playwright.sync_api import sync_playwright, expect
from browser_fitting import CAPTURE, synthesize


def png(index):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    head = struct.pack(">2I5B", 2, 2, 8, 2, 0, 0, 0)
    rows = (bytes([0]) + bytes([index * 20, 50, 10]) * 2) * 2
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")


def rehearse(url, directory):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", args=["--autoplay-policy=no-user-gesture-required"])
        page = browser.new_page(service_workers="block", viewport={"width":1024,"height":768})
        page.set_default_timeout(12000)
        errors = []
        if os.environ.get("NAAP_FIXTURE_TRACE"):
            page.on("response",lambda r:print("Fixture recognition",r.text(),flush=True) if "/api/voice/transcribe?" in r.url else None)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.add_init_script(CAPTURE + """
          const original = navigator.mediaDevices.getUserMedia;
          window.openCount = 0;
          navigator.mediaDevices.getUserMedia = (...args) => {window.openCount++;return original(...args);};
        """)
        page.goto(url + "/app")
        page.get_by_role("button",name="Kurti",exact=True).click()
        page.locator('#cmd-in').fill('name Meena')
        page.locator('#cmd-in').press('Enter')
        page.get_by_role("button",name="Speak",exact=True).click()
        page.wait_for_function('window.fixtureAudio?.state==="running"')
        def say(index):
            page.evaluate("s=>replay(s)",base64.b64encode((directory/f"fitting-turn-{index}.wav").read_bytes()).decode())
        page.get_by_role("button",name="Design & billing",exact=True).click()
        sheet=page.get_by_role("dialog")
        expect(sheet.get_by_role("button",name="Stop listening")).to_be_visible()
        say(0)
        expect(sheet.locator(".work-voice-review")).to_contain_text("Shipping ₹75")
        page.wait_for_function("timings.some(t=>t.event==='speech starts' && t.ms>0)")
        say(1)
        expect(sheet.get_by_label("Shipping (₹)")).to_have_value("75")
        sheet.get_by_label("Pieces in this design").fill("3")
        sheet.get_by_text("Sketch & cloth photo",exact=True).click()
        sheet.get_by_label("Piece number").fill("2")
        sheet.get_by_label("Photo subject").select_option("lace")
        sheet.get_by_label("Photo label").fill("Blue lace")
        for i in range(11):
            sheet.get_by_label("Choose image").set_input_files({"name":f"{i}.png","mimeType":"image/png","buffer":png(i)})
            if i<10:
                expect(sheet.locator(".work-photo")).to_have_count(i+1)
        expect(sheet.get_by_role("alert")).to_contain_text("eleventh")
        expect(sheet.locator(".work-photo")).to_have_count(10)
        say(2)
        expect(page.get_by_role("dialog")).to_have_count(0)
        expect(page.get_by_text("Fitting record",exact=True)).to_be_visible()
        assert page.evaluate("window.openCount")==1
        page.get_by_text("Fitting record",exact=True).click()
        page.get_by_label("Keep this summary with the order").check()
        page.get_by_text("Attach a spoken instruction",exact=True).click()
        expect(page.get_by_role("button",name="Record instruction",exact=True)).to_be_disabled()
        page.get_by_label("Shop operator agrees to record").check()
        page.get_by_label("Customer agrees to record").check()
        page.get_by_role("button",name="Record instruction",exact=True).click()
        expect(page.get_by_role("button",name="Stop recording")).to_be_visible()
        say(3)
        page.wait_for_function("performance.now()>voicedEnd+300")
        page.get_by_role("button",name="Stop recording").click()
        expect(page.locator("audio[controls]")).to_be_visible()
        keep = page.get_by_role("button",name="Keep this recording")
        expect(keep).to_be_disabled()
        page.locator("audio[controls]").evaluate("player => player.play()")
        expect(keep).to_be_enabled(timeout=16000)
        keep.click()
        assert page.evaluate("window.openCount")==1
        say(5)
        page.wait_for_function("performance.now()>voicedEnd+2400")
        assert page.evaluate("async()=>await (await import('/src/lib/db.ts')).db.orders.count()")==0
        say(4)
        page.locator(".printme").wait_for(state="attached",timeout=16000)
        saved=page.evaluate("""async () => {
          const {db,saveDraft}=await import('/src/lib/db.ts');
          const o=(await db.orders.toArray())[0];
          const again=await saveDraft({sessionUid:o.uid,items:o.items,active:0},'Customer');
          const clip=await db.clips.get(o.uid);
          const item=o.items[0];
          return {count:await db.orders.count(),same:again.id===o.id,record:o.fittingRecord,clip:clip.blob.size,
            expires:clip.expiresAt>Date.now(),links:item.piecePhotos,shipping:o.shipping};
        }""")
        assert saved["count"]==1 and saved["same"] and saved["clip"]>0 and saved["expires"], saved
        assert saved["record"]["confirmedBy"]=="operator" and saved["shipping"]==75
        assert len(saved["links"])==10 and all(link["piece"]==2 for link in saved["links"])
        assert saved["links"][0]["label"]=="Blue lace"
        lifecycle=page.evaluate("""async () => {
          const {db,deleteOrder,restoreRemoved}=await import('/src/lib/db.ts');
          const {readBackup}=await import('/src/lib/backup.ts');
          const orders=await db.orders.toArray(), customers=await db.customers.toArray(),photos=await db.photos.toArray();
          const backup=readBackup(JSON.stringify({orders,customers,photos}));
          const uid=orders[0].uid;
          const removed=await deleteOrder(orders[0].id);
          const detached=(await db.clips.get(uid))===undefined;
          await restoreRemoved(removed);
          return {detached,privateAfterUndo:(await db.clips.get(uid))===undefined,
            links:backup.orders[0].items[0].piecePhotos.length,
            summary:backup.orders[0].fittingRecord.lines.length};
        }""")
        assert lifecycle["detached"] and lifecycle["privateAfterUndo"] and lifecycle["links"]==10 and lifecycle["summary"]>0, lifecycle
        assert not errors, errors
        print("PASS: one microphone across fitting, billing and the opt-in clip; spoken checkout; ten piece-specific photos; duplicate save returns the same order.")
        browser.close()


def hindi_fixture(url, words):
    from urllib.request import Request, urlopen
    request=Request(url+'/api/voice/speak',data=json.dumps({"text":words,"lang":"hi"}).encode(),
                    headers={"Content-Type":"application/json","Origin":url})
    with urlopen(request,timeout=35) as response:
        return base64.b64encode(response.read()).decode()


def rehearse_hindi(url, stress=False):
    introduction=hindi_fixture(url,"सूरज जी का माप ले रहे हैं।")
    phrases=[hindi_fixture(url,p) for p in ("छाती साढ़े चौंतीस, कमर तीस, कंधा पंद्रह।","नहीं, कमर इकतीस।")]
    with tempfile.TemporaryDirectory() as tmp:
        synthesize(Path(tmp),["Sleeve length twenty."])
        english=base64.b64encode((Path(tmp)/'fitting-turn-0.wav').read_bytes()).decode()
    with sync_playwright() as playwright:
        browser=playwright.chromium.launch(channel="chrome",args=["--autoplay-policy=no-user-gesture-required"])
        page=browser.new_page(service_workers="block")
        if os.environ.get("NAAP_FIXTURE_TRACE"):
            page.on("response",lambda r:print("Fixture recognition",r.text(),flush=True) if "/api/voice/transcribe?" in r.url else None)
        # Start with an English shop created before microphone and display preferences were separated.
        page.add_init_script(CAPTURE + ("\nwindow.fasterNoisyFixture=true;" if stress else ""))
        page.goto(url+"/app")
        page.get_by_role("button",name="Kurti",exact=True).click()
        page.evaluate("observeBoxes()")
        page.get_by_role("button",name="Speak",exact=True).click()
        page.wait_for_function('window.fixtureAudio?.state==="running"')
        page.wait_for_timeout(1400)
        expect(page.locator('#fitting-language')).to_have_value('auto')
        page.evaluate("s=>replay(s)",introduction)
        expect(page.get_by_text("Suraj",exact=True).first).to_be_visible(timeout=12000)
        expect(page.locator(".voice-transcript > p")).to_contain_text(re.compile("suraj",re.I))
        print("English screen, Hindi introduction: customer Suraj filled.",flush=True)
        for i,encoded in enumerate(phrases):
            page.evaluate("s=>replay(s)",encoded)
            expected={"chest":"34½", "waist":"30", "shoulder":"15"} if i==0 else {"waist":"31"}
            for key,value in expected.items():
                box=page.locator('.measure-cell[data-state=captured][data-field='+key+'] strong')
                if key=="chest":
                    expect(box).to_have_text(re.compile(r'34(?:½|\.5)'),timeout=12000)
                else:
                    expect(box).to_contain_text(value,timeout=12000)
            page.wait_for_function("timings.some(row=>row.event==='speech starts' && row.ms>=0)",timeout=10000)
            print("Hindi turn",i+1,json.dumps(page.evaluate("timings.filter(row=>row.ms>=0)")),flush=True)
            page.wait_for_timeout(2300)
        page.evaluate("s=>replay(s)",english)
        expect(page.locator('.measure-cell[data-state=captured][data-field=sleeve_length] strong')).to_contain_text("20",timeout=12000)
        print("English switch in same fitting",json.dumps(page.evaluate("timings.filter(row=>row.event==='box')")),flush=True)
        browser.close()


def rehearse_groups(url):
    purple=hindi_fixture(url,"पर्पल वाले की कमर बत्तीस।")
    with tempfile.TemporaryDirectory() as tmp:
        synthesize(Path(tmp),["Group one, piece two, chest thirty-seven."])
        piece=base64.b64encode((Path(tmp)/'fitting-turn-0.wav').read_bytes()).decode()
    with sync_playwright() as playwright:
        browser=playwright.chromium.launch(channel="chrome",args=["--autoplay-policy=no-user-gesture-required"])
        page=browser.new_page(service_workers="block")
        page.add_init_script(CAPTURE)
        if os.environ.get("NAAP_FIXTURE_TRACE"):
            page.on("response",lambda r:print("Fixture recognition",r.text(),flush=True) if "/api/voice/transcribe?" in r.url else None)
        page.set_default_timeout(8500)
        page.goto(url+"/app/catalogue?sample&lang=en")
        page.get_by_role("button").filter(has_text="BL-01").first.click()
        page.get_by_role("button",name="Use this design").click()
        sheet=page.get_by_role("dialog")
        for index in range(2):
            if index:
                sheet.get_by_role("button",name="New design with this fit").click()
                sheet.get_by_label("Design from catalogue").select_option("BL-02")
                sheet.get_by_role("button",name="Use this design").click()
            sheet.get_by_text("Sketch & cloth photo",exact=True).click()
            sheet.get_by_label("Photo label").fill("Blue silk" if index==0 else "Blue cotton")
            sheet.get_by_label("Choose image").set_input_files({"name":"cloth.png","mimeType":"image/png","buffer":png(index)})
            expect(sheet.locator(".work-photo img").first).to_be_visible()
            if index==0:
                sheet.get_by_label("Pieces in this design").fill("3")
                sheet.get_by_label("Photo label").fill("Purple silk")
                sheet.get_by_label("Choose image").set_input_files({"name":"purple.png","mimeType":"image/png","buffer":png(2)})
                expect(sheet.locator(".work-photo img")).to_have_count(2)
        def turn(words):
            sheet.get_by_label("Type or dictate instructions").fill(words)
            sheet.get_by_role("button",name="Review instructions").click()
        turn("Blue blouse waist 31.5 peeche V shipping 75")
        expect(sheet.get_by_role("status").filter(has_text="Which group?")).to_be_visible()
        expect(sheet.locator(".work-voice-review")).to_contain_text("Shipping")
        turn("second")
        expect(sheet.locator(".work-voice-review")).to_contain_text("Group 2")
        expect(sheet.locator(".work-voice-review")).to_contain_text("V back")
        sheet.get_by_role("button",name="Apply details").click()
        expect(sheet.get_by_label("Shipping (₹)")).to_have_value("75")
        sheet.get_by_role("button",name="Listen",exact=True).click()
        page.wait_for_function('window.fixtureAudio?.state==="running"')
        page.wait_for_timeout(750)
        page.evaluate("s=>replay(s)",purple)
        expect(sheet.locator(".work-voice-review")).to_contain_text("Group 1")
        expect(sheet.locator(".work-voice-review")).to_contain_text("Purple silk")
        sheet.get_by_role("button",name="Apply details").click()
        page.evaluate("s=>replay(s)",piece)
        expect(sheet.locator(".work-voice-review")).to_contain_text("Piece 2 of 3")
        sheet.get_by_role("button",name="Apply details").click()
        sheet.get_by_role("button",name="Stop listening",exact=True).click()
        turn("Group 1 piece 4 chest 99")
        expect(sheet.locator(".work-voice-review")).to_have_count(0)
        sheet.get_by_role("button",name="Save",exact=True).click()
        draft=page.evaluate("() => Object.values(localStorage).map(v=>{try{return JSON.parse(v)?.draft;}catch{return null;}}).find(Boolean)")
        assert draft["items"][1]["measurements"]["waist"]==31.5, draft
        first=draft["items"][0]
        assert first["quantity"]==3 and first["measurements"]["waist"]==32
        assert first["measurements"].get("chest")!=37 and first["pieceMeasurements"]=={"2":{"chest":37}}
        assert not draft["items"][1].get("pieceMeasurements")
        assert draft["items"][1]["requirements"]["backStyle"]=="v"
        memory=page.evaluate("""async draft=>{
          const {db,saveDraft}=await import('/src/lib/db.ts');
          const {readBackup}=await import('/src/lib/backup.ts');
          const {resolveFittingCustomer,reusableChoices}=await import('/src/lib/fittingMemory.ts');
          const o=await saveDraft({...draft,customerName:'Fictional QA Customer',newCustomer:true},'Customer',{shopName:'QA'},undefined,undefined,draft.items[1].groupId);
          const c=await db.customers.get(o.customerId);
          const roundtrip=readBackup(JSON.stringify({customers:[c],orders:[o],photos:await db.photos.toArray()}));
          return {back:c.designPreferences?.[0]?.choices.backStyle,
            restored:roundtrip.customers[0].designPreferences[0].choices.backStyle,
            restoredChest:roundtrip.orders[0].items[0].pieceMeasurements[2].chest,
            scope:resolveFittingCustomer([c],{customerName:c.name}).customer.id===o.customerId,
            privateExcluded:reusableChoices({garment:'blouse',measurements:{},requirements:{instructions:'private'}})===undefined};
        }""",draft)
        assert memory=={"back":"v","restored":"v","restoredChest":37,"scope":True,"privateExcluded":True}, memory
        print("PASS: blue required a group choice, purple selected group one, chest 37 applied only to piece 2 of 3 and survived backup; piece 4 was refused.")
        browser.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url",default="http://127.0.0.1:5184")
    parser.add_argument("--groups",action="store_true")
    parser.add_argument("--hindi",action="store_true")
    parser.add_argument("--stress",action="store_true",help="Run the bilingual fitting 15% faster with a 130 Hz hum at 15 dB SNR")
    args=parser.parse_args()
    if args.hindi or args.stress:
        rehearse_hindi(args.url.rstrip("/"),args.stress)
        raise SystemExit(0)
    if args.groups:
        rehearse_groups(args.url.rstrip("/"))
        raise SystemExit(0)
    with tempfile.TemporaryDirectory() as tmp:
        directory=Path(tmp)
        synthesize(directory,["Shipping seventy five.","Yes.","Done.","Blue lace on the second piece.","Save order.","Yes."])
        rehearse(args.url.rstrip("/"),directory)
