import {interpret, phrase, readQuantity} from './speech.mjs';
import {eventOf, inPeriod, localDate, makePayment, money, receivedDuring, shortDate, stats, toFields, workData} from './core.mjs';
import {$, html, icon, localeOf, words} from './ui.mjs';

const slots = {employer:'askEmployer',hours:'askHours',wage:'askWage',received:'askReceived',amount:'askAmount'};
const examples = {
  en: ['I worked eight hours for Ravi today, wage seven hundred, received four hundred.',
    'Ravi paid me another 200 today.','How much is pending from Ravi?'],
  te: ['Nenu ee roju enimidi gantalu pani chesanu. Na coolie ₹700. Naaku ₹400 icharu.',
    'రవి నాకు మరో 200 రూపాయలు ఇచ్చారు.', 'నాకు ఎంత బాకీ ఉంది?'],
  hi: ['आज मैंने रवि के लिए 8 घंटे काम किया, मज़दूरी 700 रुपये, मिले 400 रुपये।','रवि ने मुझे 200 रुपये दिए।','मेरा कितना बकाया है?'],
  ta: ['இன்று ரவியிடம் 8 மணி நேரம் வேலை செய்தேன். கூலி 700 ரூபாய், பெற்றது 400 ரூபாய்.','ரவி 200 ரூபாய் கொடுத்தார்.','எவ்வளவு பாக்கி உள்ளது?'],
  kn: ['ಇಂದು ರವಿ ಬಳಿ 8 ಗಂಟೆ ಕೆಲಸ ಮಾಡಿದೆ. ಕೂಲಿ 700 ರೂಪಾಯಿ, ಸಿಕ್ಕಿದ್ದು 400 ರೂಪಾಯಿ.','ರವಿ 200 ರೂಪಾಯಿ ಕೊಟ್ಟರು.','ಎಷ್ಟು ಬಾಕಿ ಇದೆ?']
};

export function createAssistant(ctx) {
  const dlg = $('#voice-dialog'), note = $('#note'), listenButton = $('#listen');
  let convo = {}, prepared = null, busy = false, recognition = null, spoken = null, micRun = 0, inputJob = 0;
  let handsFree = false, activeVoice = false, localRecording = null, playback = null, prior = '', choices = [];
  let replyAudio = null, replyURL = null, replyJob = 0, lastPrefs = '';
  const lang = () => ctx.lang();
  const t = key => words(lang(), key);
  const sayKey = (key, vars) => phrase(lang(),key,vars);
  const format = value => money(value,lang());
  const sayDate = value => shortDate(value,lang(),true);
  const fresh = () => ({kind:null,fields:{},stage:'start',target:null,editId:null});
  const aliases=[['ravi','రవి','रवि','ரவி','ರವಿ'],['ramesh','రమేష్','रमेश','ரமேஷ்','ರಮೇಶ್'],
    ['suresh','సురేష్','सुरेश','சுரேஷ்','ಸುರೇಶ್'],['lakshmi','లక్ష్మి','लक्ष्मी','லட்சுமி','ಲಕ್ಷ್ಮಿ']];
  const nameKey = value => {
    const name=String(value||'').trim().normalize('NFC').toLocaleLowerCase().replace(/['’]s$/,'').replace(/\s+/g,' ');
    return aliases.find(group=>group.includes(name))?.[0] ?? name;
  };
  const rows = () => ctx.rows();
  const status = message => {$('#voice-status').textContent = message;};
  const button = (action,label,primary=false,extra='') => '<button type="button" class="button ' +
    (primary?'primary':'secondary') + '" data-v="'+action+'" '+extra+'>'+html(label)+'</button>';

  function stopSpeech() {
    replyJob++;
    if(replyAudio){replyAudio.onended=null;replyAudio.pause();replyAudio=null;}
    if(replyURL){URL.revokeObjectURL(replyURL);replyURL=null;}
    if (spoken) spoken.onend = null;
    spoken = null;
    window.speechSynthesis?.cancel();
  }
  function micUI(on) {
    activeVoice = on;
    listenButton.setAttribute('aria-pressed',String(on));
    listenButton.innerHTML = icon(on?'circle-stop':'mic') + html(t(on?'pause':'speak'));
  }
  function stopMic() {
    micRun++;
    if (recognition) {recognition.onend = recognition.onerror = recognition.onresult = null; recognition.abort(); recognition = null;}
    if (localRecording) {localRecording.cancel(); localRecording = null;}
    micUI(false);
  }
  function resumeListening() {
    const token=replyJob;
    if(handsFree && dlg.open && ['slot','choose','confirm','correct'].includes(convo.stage))
      setTimeout(()=>{if(token===replyJob && handsFree && dlg.open && !activeVoice)startMic();},220);
  }
  async function read(message) {
    stopSpeech();
    if (!dlg.open || !$('#read-aloud').checked) return;
    const token=replyJob;
    if(lang()!=='en' && $('#host-voice').checked && (ctx.config().hostVoice || (lang()==='te' && ctx.config().teluguVoice))) {
      try {
        const res=await fetch('api/speak',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({text:message,language:lang()}),signal:AbortSignal.timeout(40000)});
        if(!res.ok)throw Error();
        const blob=await res.blob();
        if(token!==replyJob || !dlg.open)return;
        replyURL=URL.createObjectURL(blob);replyAudio=new Audio(replyURL);
        replyAudio.onended=resumeListening;
        await replyAudio.play();return;
      }catch{if(token!==replyJob || !dlg.open)return;}
    }
    if (!window.speechSynthesis)return;
    const u = new SpeechSynthesisUtterance(message);
    u.lang = localeOf(lang());
    const voices = speechSynthesis.getVoices();
    const voice = voices.find(v => v.lang === u.lang) || voices.find(v => v.lang.split(/[-_]/)[0] === lang());
    if (voice) u.voice = voice;
    if (voices.length && !voice && lang() !== 'en') {
      status('No installed voice for this language. The reply is shown above.');
      return;
    }
    spoken = u;
    u.onend = () => {if(spoken===u)resumeListening();};
    speechSynthesis.speak(u);
  }
  function answer(message, {speak=true,actions='',review=''}={}) {
    prior = message;
    $('#speech-output').textContent = message;
    $('#voice-actions').innerHTML = actions;
    $('#review').innerHTML = review;
    if (speak) read(message);
  }
  function remember() {
    ctx.keepDraft(prepared || ['slot','choose','correct'].includes(convo.stage) ? {...convo} : null);
  }
  function amounts(items) {
    return '<div class="review-grid">'+items.map(([k,v]) => '<div><span>'+html(k)+'</span><strong>'+html(v)+'</strong></div>').join('')+'</div>';
  }
  function setSlot(slot,key) {
    prepared = null;
    convo.stage = 'slot'; convo.slot = slot;
    answer(sayKey(key) || key, {actions:button('form',t('form'))});
    remember();
  }
  function checkWork() {
    for (const s of ['employer','hours','wage','received']) {
      if (convo.fields[s] == null || convo.fields[s] === '') return setSlot(s,slots[s]);
    }
    if (Number(convo.fields.overtimeHours)>0 && (convo.fields.overtimePay == null || convo.fields.overtimePay === ''))
      return setSlot('overtimePay',t('otPay')+'?');
    let data;
    try {data=workData(convo.fields);} catch(e) {
      convo.stage='correct'; prepared=null;
      answer(e.message,{actions:button('form',t('edit'),true)});remember();return;
    }
    const existing = rows().find(r=>r.id===convo.editId);
    if (convo.editId && !existing) {answer(sayKey('empty'));return;}
    if (existing) data.parent = convo.parent ?? existing.version;
    prepared=eventOf(existing?'edit':'work',data,existing?.id);
    const later = existing ? existing.paid - existing.initial : 0;
    const earned=data.base+data.extra, paid=data.initial+later, left=Math.max(0,earned-paid);
    convo.stage='confirm';
    let message=sayKey('confirmWork',{employer:data.employer,date:sayDate(data.date),hours:data.hours+data.overtimeHours,
      total:format(earned),received:format(paid),balance:format(left)});
    if (paid>earned) message += ' '+sayKey('overpay');
    const review=amounts([[t('earnedShort'),format(earned)],[t('paidShort'),format(paid)],[t('balanceShort'),format(left)]]);
    answer(message,{review,actions:button('save',t('confirm'),true)+button('form',t('edit'))+button('cancel',t('cancel'))});
    remember();
  }
  function checkPayment() {
    const f=convo.fields;
    if (!f.employer && !convo.target) return setSlot('employer','askEmployer');
    if (f.amount==null || f.amount==='') return setSlot('amount','askAmount');
    const possible=rows().filter(r=>r.balance>0 && (!f.employer || nameKey(r.employer)===nameKey(f.employer)));
    const chosen=convo.target ? possible.find(r=>r.id===convo.target) : possible.length===1 ? possible[0] : null;
    if (convo.target && !chosen) convo.target=null;
    if (!chosen) {
      if (!possible.length) {delete f.employer; return setSlot('employer','noMatch');}
      choices=possible; convo.stage='choose'; prepared=null;
      const detail=choices.map((r,i)=>(i+1)+'. '+shortDate(r.date,lang())+', '+r.employer+', '+format(r.balance)).join('. ');
      answer(sayKey('chooseShift',{detail}),{actions:choices.map((r,i)=>button('choose', (i+1)+' · '+
        shortDate(r.date,lang())+' · '+r.employer+' · '+format(r.balance),false,'data-id="'+html(r.id)+'"')).join('')});
      remember();return;
    }
    let data;
    try {data=makePayment(chosen,f.amount,f.date || localDate());} catch(e) {
      if (Number(f.amount)*100>chosen.balance) {delete f.amount;return setSlot('amount','overpay');}
      delete f.amount;convo.stage='slot';convo.slot='amount';
      answer(e.message);remember();return;
    }
    convo.target=chosen.id; f.employer=chosen.employer; convo.stage='confirm';
    prepared=eventOf('payment',data,chosen.id);
    const left=chosen.balance-data.amount;
    const msg=sayKey('confirmPayment',{employer:chosen.employer,amount:format(data.amount),balance:format(left)});
    answer(msg+' '+shortDate(chosen.date,lang(),true),{review:amounts([[t('balanceShort'),format(chosen.balance)],
      [t('receipt'),format(data.amount)],[t('balance'),format(left)]]),actions:button('save',t('confirm'),true)+
      button('changeAmount',t('edit'))+button('cancel',t('cancel'))});remember();
  }
  function advance() {if (convo.kind==='payment') checkPayment(); else checkWork();}
  function showQuery(parsed) {
    const period = parsed.period || 'all', query = parsed.query || 'balance';
    const employer=parsed.fields?.employer;
    const byName=rows().filter(r=>!employer || nameKey(r.employer)===nameKey(employer));
    const filtered=byName.filter(r=>inPeriod(r.date,period)), totals=stats(filtered);
    let detail='';
    if (query==='balance') {
      const map = new Map();
      filtered.forEach(r=>map.set(r.employer,(map.get(r.employer)||0)+r.balance));
      detail=[...map].filter(([,v])=>v>0).map(([k,v])=>k+' '+format(v)).join(', ');
    } else if (query==='history') detail=filtered.slice(0,5).map(r=>shortDate(r.date,lang())+' · '+r.employer+' · '+format(r.earned)).join('. ');
    const total = {received:receivedDuring(byName,period),balance:totals.balance,earnings:totals.earned}[query] ?? 0;
    convo=fresh();prepared=null;remember();
    if (!byName.length) return answer(sayKey('empty'));
    answer(sayKey(query,{total:format(total),days:totals.days,detail}),{review:amounts([[t('employer'),employer || t('all')],
      [t('date'),t(period)],[t(query==='days'?'days':query==='received'?'paidShort':query==='earnings'?'earnedShort':'balanceShort'),
      query==='days'?String(totals.days):query==='history'?String(filtered.length):format(total)]])});
  }
  async function save() {
    if (busy || !prepared) return;
    const event=prepared;
    busy=true;handsFree=false;stopMic();stopSpeech();
    $('#voice-actions').querySelectorAll('button').forEach(b=>b.disabled=true);
    try {
      await ctx.commit(event);
      convo=fresh();prepared=null;remember();
      const message=sayKey('saved');
      answer(message,{actions:button('done',t('overview'),true)});status('');
    } catch(e) {
      answer(e.message,{actions:button('review',t('reviewEntry'),true)+button('cancel',t('cancel'))});
    } finally {busy=false;}
  }
  function cancel() {convo=fresh();prepared=null;handsFree=false;remember();answer(sayKey('cancelled'));status('');}
  async function handle(input, fromMic=false) {
    const text=input.trim();
    if (!text || busy || !dlg.open) return;
    stopMic();stopSpeech();if (!fromMic) handsFree=false;
    const job=++inputJob;
    note.value=''; status('');$('#heard').hidden=false;$('#heard-text').textContent=text;
    if(/\b(?:download|export|share)\b.*\b(?:report|records|summary)\b|నివేదిక|रिपोर्ट|அறிக்கை|ವರದಿ/iu.test(text)) {
      dlg.close();ctx.report();return;
    }
    const switches={english:'en',telugu:'te','తెలుగు':'te',hindi:'hi','हिन्दी':'hi','हिंदी':'hi',tamil:'ta','தமிழ்':'ta',kannada:'kn','ಕನ್ನಡ':'kn'};
    if (switches[text.toLowerCase()]) {ctx.setLang(switches[text.toLowerCase()]);refresh();answer(sayKey('welcome'));return;}
    let p=interpret(text,lang());
    if (!p || !p.fields) p={intent:'unknown',fields:{}};
    if (p.intent==='command') {
      if (p.command==='cancel') return cancel();
      if (p.command==='repeat') {read(prior);return;}
      if (p.command==='yes' || p.command==='save') {if(prepared) await save();else answer(sayKey('help'));return;}
      if (p.command==='no' || p.command==='correct') {
        if (convo.kind && !Object.keys(p.fields).length) {prepared=null;convo.stage='correct';answer(sayKey('correct'),{actions:button('form',t('edit'))});remember();return;}
      }
    }
    if (convo.stage==='choose') {
      let picked=choices[Number(readQuantity(text))-1];
      if (!picked && p.fields.date) {const hits=choices.filter(r=>r.date===p.fields.date);if(hits.length===1)picked=hits[0];}
      if (picked) {convo.target=picked.id;return checkPayment();}
    }
    if (['start','capture'].includes(convo.stage) && $('#allow-ai').checked && ctx.config().interpretation) {
      try {
        const res=await fetch('api/interpret',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({text,language:lang(),today:localDate(),consent:true}),signal:AbortSignal.timeout(14000)});
        if (!res.ok) throw Error();
        const ai=await res.json();
        if (!dlg.open || job!==inputJob) return;
        if (['work','payment','query'].includes(ai.intent)) p={...ai,fields:{...ai.fields,...p.fields}};
      } catch {if (job!==inputJob || !dlg.open) return;status('Using the built-in interpreter.');}
    }
    if (p.intent==='query') return showQuery(p);
    const updating=['confirm','correct','slot','choose'].includes(convo.stage);
    if (convo.stage==='slot') {
      const slot=convo.slot;
      if (p.fields[slot]==null) {
        if (slot==='employer' && !Object.keys(p.fields).length && text.length<=100)
          p.fields.employer=text.replace(/^(?:for |at |employer (?:is )?)/i,'').trim().replace(/[.!।]+$/u,'');
        else if (slot!=='employer') {
          const n=readQuantity(text);
          if (n!=null) p.fields[slot]=n;
        }
      }
    }
    if (updating && convo.kind==='payment' && p.fields.amount==null && p.fields.received!=null) p.fields.amount=p.fields.received;
    if (!updating) {
      const kind=['work','payment'].includes(p.intent)?p.intent:convo.kind;
      if (!kind) {answer(sayKey('unknown'),{actions:button('form',t('form'))});return;}
      convo={...fresh(),kind,fields:{...convo.fields}};
    }
    if (convo.kind==='payment' && p.fields.employer && nameKey(p.fields.employer)!==nameKey(convo.fields.employer)) convo.target=null;
    Object.assign(convo.fields,p.fields);
    advance();
  }
  async function startMic() {
    if (!dlg.open || busy) return;
    if (activeVoice) {if(localRecording) {await localRecording.finish();return;} recognition?.stop();return;}
    stopSpeech();const serial=++micRun;
    const Native=window.SpeechRecognition || window.webkitSpeechRecognition;
    const supported=lang()==='en'?ctx.config().localSpeech:ctx.config().regionalSpeech?.includes(lang());
    if (supported && ($('#local-mic')?.checked || !Native)) {
      try {
        const {captureNote}=await import('./microphone.mjs');
        if (!dlg.open || serial!==micRun) return;
        micUI(true);status(sayKey('listen'));handsFree=false;
        localRecording=await captureNote({language:lang(),onText:text=>{if(serial!==micRun || !dlg.open) return;localRecording=null;micUI(false);handle(text,true);},
          onError:msg=>{if(serial!==micRun)return;localRecording=null;micUI(false);status(msg);}});
        if(serial!==micRun || !dlg.open) {localRecording?.cancel();localRecording=null;}
      } catch(e) {micUI(false);status(e.message);}
      return;
    }
    if (!Native) {status('Browser speech recognition is unavailable. Use device dictation, Wispr Flow, or the note field.');note.focus();return;}
    const rec=new Native();recognition=rec;
    rec.lang=localeOf(lang());rec.continuous=false;rec.interimResults=false;
    rec.onstart=()=>{if(serial!==micRun)return;micUI(true);status(sayKey('listen'));};
    rec.onerror=e=>{if(serial!==micRun)return;handsFree=false;micUI(false);
      status(e.error==='not-allowed'?'Microphone permission was declined. Use device dictation or type your note.':
        e.error==='no-speech'?sayKey('retry'):'Speech service unavailable. Try another input in Voice & privacy, or use dictation.');};
    rec.onend=()=>{if(serial===micRun){micUI(false);recognition=null;}};
    rec.onresult=e=>{
      if(serial!==micRun)return;
      const out=e.results[e.resultIndex][0];
      if(out.confidence>0 && out.confidence<0.50) {handsFree=false;answer(sayKey('retry'));return;}
      handle(out.transcript,true);
    };
    try {handsFree=true;rec.start();} catch(e) {status(e.message);micUI(false);}
  }
  function refresh() {
    const conf=ctx.config();
    $('#examples').innerHTML=(examples[lang()]||examples.en).map((_,i)=>'<button type="button" class="chip" data-example="'+i+'">'+html(t(['note','paymentNote','question'][i]))+'</button>').join('')+
      '<button type="button" class="chip" data-v="form">'+html(t('form'))+'</button>';
    $('#ai-setting').hidden=!conf.interpretation;
    $('#provider-info').textContent=conf.interpretation?'Online AI is optional. Only the note you submit is sent.':'Built-in phrase recognition is available without an AI key.';
    const localOK=lang()==='en'?conf.localSpeech:conf.regionalSpeech?.includes(lang());
    $('#local-option').hidden=!localOK;
    const clips=lang()==='en'&&localOK?['work','payment','query']:(conf.regionalClips?.[lang()]||[]);
    $('#recorded-example').hidden=!clips.length;
    $('#recorded-example').querySelectorAll('[data-audio]').forEach(b=>{
      b.hidden=!clips.includes(b.dataset.audio);b.textContent=t('clip_'+b.dataset.audio);
    });
    const hostOK=conf.hostVoice || (lang()==='te' && conf.teluguVoice);
    $('#host-voice-option').hidden=lang()==='en'||!hostOK;
    const prefs=[lang(),ctx.personal(),!!localOK,!!hostOK].join('-');
    if(lastPrefs!==prefs){$('#local-mic').checked=!!localOK && lang()!=='en';$('#host-voice').checked=!!hostOK && !ctx.personal();lastPrefs=prefs;}
    micUI(activeVoice);
  }
  async function open({listen=false,kind=null,target=null,text=null,fields=null,editId=null,parent=null,clip=null}={}) {
    inputJob++;prepared=null;handsFree=false;stopMic();stopSpeech();convo={...fresh(),kind,target,editId,parent,fields:{...(fields||{})}};
    if(!dlg.open) dlg.showModal();refresh();status('');note.value='';$('#heard').hidden=true;
    if (!clip && !kind && !text && !fields) {
      const draft=await ctx.draft();
      if (!dlg.open) return;
      if (draft?.kind) {convo=draft;advance();return;}
    }
    if (fields && (kind==='work' || target)) {advance();return;}
    answer(sayKey('help'),{speak:false});
    if(clip){$('#recorded-example').open=true;await replay(clip);}
    else if(text) await handle(text);
    else if(listen) await startMic();
    else note.focus();
  }
  function openForm() {
    if (convo.kind==='payment') {
      if (convo.stage==='confirm') {prepared=null;setSlot('amount','askAmount');}
      else if (!convo.fields.employer) setSlot('employer','askEmployer');
      else setSlot('amount','askAmount');
      return;
    }
    ctx.openForm(convo.fields || {},convo.editId,convo.parent);
  }
  dlg.addEventListener('click',e=>{
    const clip=e.target.closest('[data-audio]');
    if(clip){void replay(clip.dataset.audio);return;}
    const example=e.target.closest('[data-example]');
    if (example) {convo=fresh();prepared=null;handle((examples[lang()]||examples.en)[Number(example.dataset.example)]);return;}
    const b=e.target.closest('[data-v]');if(!b)return;
    if (b.dataset.v==='save') save();
    if (b.dataset.v==='review') advance();
    if (b.dataset.v==='cancel') cancel();
    if (b.dataset.v==='done') {dlg.close();ctx.overview();}
    if (b.dataset.v==='form') openForm();
    if (b.dataset.v==='changeAmount') {prepared=null;setSlot('amount','askAmount');}
    if (b.dataset.v==='choose') {convo.target=b.dataset.id;checkPayment();}
  });
  async function replay(name) {
    if(!['work','payment','query'].includes(name) || busy)return;
    const job=++inputJob;
    stopMic();stopSpeech();handsFree=false;
    if(playback)playback.pause();
    const code=lang();
    const path=code==='en'?'assets/'+name+'-example.wav':'assets/'+code+'-'+name+'.wav';
    const audio=new Audio(path);playback=audio;
    status(t('sampleAudio')+'…');
    try {
      const end=new Promise(resolve=>{audio.onended=resolve;audio.onpause=resolve;audio.onerror=resolve;});
      await audio.play();
      const {transcribeWav}=await import('./microphone.mjs');
      const res=await fetch(path);if(!res.ok)throw Error('Sample audio unavailable.');
      const [text]=await Promise.all([transcribeWav(await res.blob(),code),end]);
      if(job!==inputJob || !dlg.open)return;
      convo=fresh();prepared=null;await handle(text);
    }catch(e){if(job===inputJob)status(e.message);}
    finally{if(playback===audio)playback=null;}
  }
  $('#note-form').addEventListener('submit',e=>{e.preventDefault();handle(note.value);});
  note.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();handle(note.value);}});
  listenButton.addEventListener('click',startMic);
  $('#speech-repeat').addEventListener('click',()=>read(prior));
  $('#voice-close').addEventListener('click',()=>dlg.close());
  dlg.addEventListener('close',()=>{inputJob++;handsFree=false;playback?.pause();stopMic();stopSpeech();remember();});
  $('#read-aloud').addEventListener('change',()=>{if(!$('#read-aloud').checked) stopSpeech();});
  return {open,refresh,handle,reset:()=>{convo=fresh();prepared=null;}};
}
