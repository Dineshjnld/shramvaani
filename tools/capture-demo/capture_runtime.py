"""Record actual browser interactions and collect the audio elements they played.
Original media is read from same-origin URLs or the live app's response blobs.
The cursor overlay marks real pointer events and does not change application state.
"""
from pathlib import Path
from time import perf_counter
import base64
import json
import os
import subprocess
import wave
from playwright.sync_api import sync_playwright

SOURCE=Path(__file__).resolve().parent
STAGE=Path(os.environ.get("SHRAMVAANI_CAPTURE_DIR","demo-capture")).resolve()
STAGE.mkdir(parents=True,exist_ok=True)
WIDTH,HEIGHT=1280,640
NARRATION_SECONDS={cue["key"]:cue["seconds"] for cue in json.loads((SOURCE/"story.json").read_text(encoding="utf-8")) if "seconds" in cue}

CURSOR = """
(() => {
  const draw = () => {
    if (document.querySelector('[data-demo-pointer]')) return;
    const cursor = document.createElement('div');
    cursor.setAttribute('data-demo-pointer', '');
    cursor.setAttribute('aria-hidden', 'true');
    Object.assign(cursor.style, {
      position:'fixed', width:'22px', height:'22px', background:'transparent',
      zIndex:'2147483647', pointerEvents:'none', top:'0', left:'0', display:'none'
    });
    cursor.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M3 2v18l5.4-4.5 3.3 6.8 3-1.5-3.5-6.5h7.3z" fill="#fff" stroke="#17272B" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(cursor);
    let halo;
    const put = e => {
      const layer = [...document.querySelectorAll('dialog[open]')].at(-1) || document.documentElement;
      if (cursor.parentElement !== layer) layer.appendChild(cursor);
      cursor.style.left = e.clientX + 'px'; cursor.style.top = e.clientY + 'px';
      cursor.style.display = 'block';
    };
    document.addEventListener('mousemove', put, true);
    document.addEventListener('pointerdown', e => {
      put(e);
      halo?.remove(); halo = document.createElement('div');
      Object.assign(halo.style, {
        position:'fixed',pointerEvents:'none',zIndex:'2147483646',left:(e.clientX-12)+'px',
        top:(e.clientY-12)+'px',width:'24px',height:'24px',border:'2px solid #248971',
        borderRadius:'50%',opacity:'.9'
      });
      cursor.parentElement.append(halo);
      halo.animate([{transform:'scale(.6)',opacity:.95},{transform:'scale(1.55)',opacity:0}],{duration:350,fill:'forwards'});
      const thisHalo=halo;
      setTimeout(()=>thisHalo.remove(),380);
    },true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',draw,{once:true}); else draw();
})();
"""


OBSERVE_AUDIO = """
(() => {
  window.__demoAudioEvents = [];
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function(...args){
    this.addEventListener('playing', () => {
      const event = {at:performance.now(), src:this.currentSrc || this.src, duration:this.duration, data:null};
      window.__demoAudioEvents.push(event);
      const take = () => fetch(event.src).then(r=>r.blob()).then(blob=>new Promise((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);
      })).then(uri=>{event.data=uri.split(',')[1];}).catch(err=>{event.error=String(err);});
      if(event.src.startsWith('blob:') || event.src.startsWith('data:') || new URL(event.src,location.href).origin===location.origin) take();
      this.addEventListener('ended',()=>event.end=performance.now(),{once:true});
      this.addEventListener('pause',()=>event.stop=performance.now(),{once:true});
    }, {once:true});
    return play.apply(this,args);
  };
})();
"""

class Film:
    def __init__(self, page):
        self.page=page
        self.t0=perf_counter()
        self.clock0=page.evaluate("performance.now()")
        self.cues=[]
        self.until=self.t0
        self.last=(WIDTH/2, HEIGHT/2)
    def wait(self,seconds):
        self.page.wait_for_timeout(max(0, seconds*1000))
    def rest(self,extra=0.35):
        if self.cues:
            self.wait(max(0,self.until-perf_counter()) + extra)
    def at(self,seconds):
        self.wait(max(0,self.cues[-1]['at']+self.t0+seconds-perf_counter()))
    def cue(self,key):
        self.rest()
        now=perf_counter()
        duration = NARRATION_SECONDS[key]
        self.cues.append({'key':key,'at':now-self.t0})
        self.until=now+duration
    def move(self, locator):
        locator.scroll_into_view_if_needed()
        box=locator.bounding_box()
        assert box, locator
        self.page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2,steps=9)
        self.wait(.15)
    def click(self, locator):
        self.move(locator)
        locator.click()
    def type(self, locator, value, delay=37):
        self.click(locator)
        locator.press_sequentially(value, delay=delay)
    def finish(self,video,context):
        self.rest(.7)
        total=perf_counter()-self.t0
        self.wait(.55)
        context.close()
        src=Path(video.path())
        probe=subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(src)],capture_output=True,check=True,text=True)
        length=float(probe.stdout.strip())
        timeline=dict(cues=self.cues, end=total, width=WIDTH,height=HEIGHT,
                      in_point=max(0,length-.55-total),source=str(src))
        (STAGE/'timeline.json').write_text(json.dumps(timeline,indent=2),encoding='utf-8')
        return src, timeline


class RegionFilm(Film):
    def __init__(self, page, rehearsal=False):
        super().__init__(page)
        self.rehearsal=rehearsal
        self.segments=[]
    def at(self,sec):
        if not self.rehearsal:
            super().at(sec)
    def wait(self,secs):
        if self.rehearsal: self.page.wait_for_timeout(min(.15,max(0,secs))*1000)
        else: super().wait(secs)
    def count(self):
        return self.page.evaluate("window.__demoAudioEvents.length")
    def capture_media(self,idx,key):
        self.page.wait_for_function("(i)=>!!window.__demoAudioEvents[i]?.data",arg=idx,timeout=12500)
        event=self.page.evaluate("(i)=>window.__demoAudioEvents[i]",idx)
        audio=base64.b64decode(event.pop("data"))
        original=STAGE/(key+'-actual.bin')
        original.write_bytes(audio)
        p=subprocess.run(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(original)],capture_output=True,check=True)
        info=json.loads(p.stdout)
        print("Observed",key,info["streams"][0]["codec_name"],info["streams"][0].get("sample_rate"),info["format"]["duration"],flush=True)
        subprocess.run(['ffmpeg','-y','-loglevel','error','-i',str(original),'-ar','22050','-ac','1','-c:a','pcm_s16le',str(STAGE/(key+'.wav'))],check=True)
        with wave.open(str(STAGE/(key+'.wav')), 'rb') as f:
            length=f.getnframes()/f.getframerate()
        at=(event['at']-self.clock0)/1000
        self.cues.append({'key':key,'at':at})
        self.until=max(self.until,self.t0+at+length)
        self.segments.append({'key':key,'at':at,'duration':length,'source':event['src'][:120]})
        return length
