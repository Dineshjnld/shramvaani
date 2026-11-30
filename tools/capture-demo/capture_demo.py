"""Capture a fresh sample ledger. Run with --film to save a timed walkthrough."""
import os
from argparse import ArgumentParser
from contextlib import suppress
from pathlib import Path
import csv
import json
import re
from playwright.sync_api import sync_playwright, expect, TimeoutError as BrowserTimeout
from capture_runtime import OBSERVE_AUDIO, RegionFilm, SOURCE, STAGE, WIDTH, HEIGHT, CURSOR

parser=ArgumentParser()
parser.add_argument('url')
parser.add_argument('--film', action='store_true')
parser.add_argument('--pay-lang', default='te')
parser.add_argument('--query-lang', default='te')
parser.add_argument('--tour-voice', default='')
parser.add_argument('--readback', choices=['required','optional'], default='required')
parser.add_argument('--typed-query', action='store_true')
args=parser.parse_args()
tour_audio=set(filter(None,args.tour_voice.split(',')))
names={'te':'Telugu','en':'English','hi':'Hindi','ta':'Tamil','kn':'Kannada'}
money=lambda n: re.compile(r'(?:₹\s*'+str(n)+r'\b|\b'+str(n)+r'\s*₹)')
ravi=re.compile(r'^(?:ravi|rav[iī]|రవి|రవీ|రవికి|రావి|रवि|ரவி|ರವಿ)$',re.I)

def record(pg,film):
    voice=pg.locator('#voice-dialog'); note=pg.locator('#note'); output=pg.locator('#speech-output')
    yes=voice.locator('[data-v=save]'); done=voice.locator('[data-v=done]'); language=pg.locator('#language')
    view=pg.locator('#view'); nav=pg.locator('#navigation')
    story=json.loads((SOURCE/'story.json').read_text(encoding='utf-8'))
    words={v['key']:v for v in story}
    def snap(label):
        actual=output.inner_text() if voice.is_visible() else view.inner_text().replace('\n',' ')[:230]
        print(label,actual,flush=True)
        if not args.film:
            pg.screenshot(path=STAGE/(label+'-regional.png'))
    def reply_event(i,key,required=False,timeout=4300):
        try:
            pg.wait_for_function("(n)=>window.__demoAudioEvents.length>n",arg=i,timeout=timeout)
        except BrowserTimeout:
            if required:
                prior=film.count()
                film.click(pg.locator('#speech-repeat'))
                pg.wait_for_function("(n)=>window.__demoAudioEvents.length>n",arg=prior,timeout=8000)
                i=prior
            else:
                return False
        film.capture_media(i,key)
        return True
    def close():
        if voice.is_visible():
            film.click(done if done.is_visible() else pg.locator('#voice-close'))
            expect(voice).not_to_be_visible()
    def language_to(lang):
        close()
        if language.input_value()!=lang:
            film.move(language)
            language.select_option(lang)
            expect(language).to_have_value(lang)
            pg.wait_for_timeout(190)
    def launch(lang=None):
        if lang and language.input_value()!=lang: language_to(lang)
        if not voice.is_visible():
            op=pg.locator('[data-action=text]')
            if not op.count() or not op.is_visible():
                film.click(nav.locator('a[href="#overview"]'))
            film.click(op)
        expect(note).to_be_visible()
    def choose(kind):
        button=voice.locator('[data-audio="'+kind+'"]')
        if not button.is_visible():
            film.click(voice.locator('#recorded-example > summary'))
        expect(button).to_be_visible()
        film.move(button)
        return button
    def sample(kind,key,expected,confirm,readkey,required=False):
        btn=choose(kind)
        film.rest(.1)
        before=film.count()
        film.click(btn)
        film.capture_media(before,key)
        expect(output).to_contain_text(expected,timeout=45000)
        if confirm: expect(yes).to_be_visible()
        snap(key)
        seen=reply_event(before+1,readkey,required,timeout=16000 if required else 4700)
        if seen: film.rest(.2)
        return seen
    def save(key):
        film.move(yes)
        film.rest(.12)
        before=film.count()
        film.click(yes)
        expect(done).to_be_visible(timeout=9000)
        if reply_event(before,key): film.rest(.2)
        snap(key)
        close()
    def actual_currency():
        # The first displayed monetary value in a balance reply is its scope total.
        nums=re.findall(r'₹\s*([\d,]+(?:\.\d{1,2})?)',output.inner_text())
        if nums: return "₹"+nums[0]
        return None

    expect(language).to_have_value('te')
    film.cue('regional-intro')
    snap('rg-opening')
    film.at(2.2)
    launch()
    sample('work','rg-work-audio',money(300),True,'rg-work-read',args.readback=='required')
    film.cue('regional-review')
    film.at(2.4)
    film.move(pg.locator('#review strong').last)
    save('rg-shift-saved')
    # Review the work history directly before recording the next payment.
    who=pg.get_by_role('button',name=ravi).first
    if who.count():
        film.move(who)
    film.cue('regional-payment')
    film.at(2)
    launch(args.pay_lang)
    sample('payment','rg-paid-audio',money(100),True,'rg-paid-read')
    save('rg-paid-saved')
    if args.typed_query:
        film.cue('regional-typed-query')
        film.at(.4)
        launch('te')
        film.click(note)
        for word in 'రవి దగ్గర నాకు ఎంత బాకీ ఉంది?'.split():
            pg.keyboard.insert_text(word + ' ')
            film.wait(.14)
        film.move(pg.locator('#note-form button[type=submit]'))
        film.rest(.1)
        before=film.count()
        film.click(pg.locator('#note-form button[type=submit]'))
        expect(output).to_contain_text(money(100),timeout=14000)
        reply_event(before,'rg-query-read',True)
    else:
        film.cue('regional-question')
        film.at(.4)
        launch(args.query_lang)
        sample('query','rg-query-audio',money(100),False,'rg-query-read')
    assert any('100' in x for x in pg.locator('#review strong').all_inner_texts()),output.inner_text()
    film.cue('regional-total')
    film.move(pg.locator('#review strong').last)
    film.at(4)
    close()
    film.click(nav.locator('a[href="#records"]'))
    if tour_audio:
        film.cue('regional-voices')
        for code in ['hi','ta','kn']:
            language_to(code)
            if code in tour_audio:
                launch(code)
                realinput='rg-'+code+'-audio'; realreply='rg-'+code+'-read'
                sample('query',realinput,re.compile(r'₹'),False,realreply)
                amount=actual_currency()
                if amount: words[realreply]['captions']=[names[code]+' audio • Outstanding wages total '+amount+'.']
                close()
                film.click(nav.locator('a[href="#records"]'))
            else:
                film.wait(1.8)
    else:
        film.cue('regional-tour')
        for code,offset in [('hi',.4),('ta',3),('kn',5.6)]:
            film.at(offset); language_to(code); snap('rg-view-'+code)
    film.cue('regional-report')
    film.at(.55)
    language_to('en')
    film.click(nav.locator('a[href="#reports"]'))
    table=view.locator('table')
    expect(table).to_be_visible()
    master=view.locator('#all-check')
    if master.is_checked():
        film.click(master)
    else:
        for cb in view.locator('tbody input[type=checkbox]:checked').all(): film.click(cb)
    match=table.locator('tbody tr').filter(has=pg.get_by_role('button',name=ravi))
    expect(match).to_have_count(1)
    expect(match.locator('td.num b')).to_have_text(money(100))
    film.click(match.get_by_role('checkbox'))
    expect(view.locator('tbody input[type=checkbox]:checked')).to_have_count(1)
    snap('rg-report')
    film.at(7.4)
    with pg.expect_download(timeout=8000) as dl:
        film.click(pg.get_by_role('button',name='Download CSV'))
    target=STAGE/'verified-regional.csv'
    dl.value.save_as(target)
    with target.open('r',encoding='utf-8-sig',newline='') as f:
        data=list(csv.DictReader(f))
    assert len(data)==1,data
    row=data[0]
    assert row['Earned INR']=='700.00' and row['Total received INR']=='600.00' and row['Outstanding INR']=='100.00',row
    assert '200' in row['Later payments (date and INR)'] and row['Received on shift INR']=='400.00',row
    print('Validated real CSV', {k:row[k] for k in ('Employer','Earned INR','Total received INR','Outstanding INR')},flush=True)
    if args.film:
        (STAGE/'narration.json').write_text(json.dumps(story,ensure_ascii=False,indent=2),encoding='utf-8')
    snap('rg-export')

with sync_playwright() as engine:
    browser=engine.chromium.launch(channel=os.environ.get('SHRAMVAANI_BROWSER_CHANNEL') or None,headless=True,args=['--mute-audio'])
    cfg={'viewport':{'width':WIDTH,'height':HEIGHT},'device_scale_factor':1,'timezone_id':'Asia/Kolkata','locale':'en-IN','accept_downloads':True}
    if args.film: cfg.update(record_video_dir=STAGE/'recorded',record_video_size={'width':WIDTH,'height':HEIGHT})
    ctx=browser.new_context(**cfg)
    ctx.add_init_script(CURSOR);ctx.add_init_script(OBSERVE_AUDIO)
    pg=ctx.new_page();pg.set_default_timeout(6500);errors=[]
    pg.on('pageerror',lambda ex:errors.append(str(ex)))
    pg.goto(args.url,wait_until='domcontentloaded')
    try:
        pg.locator('[data-action=text]').wait_for(timeout=10000)
        pg.locator('#language').select_option('te')
        pg.evaluate('document.fonts.ready')
        pg.wait_for_timeout(1000)
        film=RegionFilm(pg,rehearsal=not args.film)
        record(pg,film)
        assert not errors,errors
        if args.film:
            src,timeline=film.finish(pg.video,ctx)
            (STAGE/'captured-audio.json').write_text(json.dumps(film.segments,indent=2),encoding='utf-8')
            print('Regional video captured',src,'seconds',timeline['end'],flush=True)
    except Exception:
        print('Last visible UI',pg.locator('body').aria_snapshot()[-8000:],flush=True)
        print('Page errors',errors,'media count',pg.evaluate('window.__demoAudioEvents.length'),flush=True)
        pg.screenshot(path=STAGE/'regional-failure.png')
        raise
    finally:
        with suppress(Exception):ctx.close()
        browser.close()
