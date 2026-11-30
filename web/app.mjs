import {csvReport, eventOf, foldLedger, inPeriod, localDate, makePayment, money, sampleEvents, shortDate, stats, statusOf, toFields} from './core.mjs';
import {createAssistant} from './assistant.mjs';
import {activeVault, lockVault, newCode, openVault, readDraft, readEvents, saveEvent, storeDraft, syncVault} from './storage.mjs';
import {$, html, icon, localeOf, words} from './ui.mjs';

const nav = [['overview','layout-dashboard'],['records','notebook-text'],['reminders','bell-ring'],['reports','file-text']];
let lang='en', period='all', page='overview', personal=null, events=[], sample=[], sampleDraft=null;
let config={sync:false,interpretation:false,localSpeech:false}, syncing=false, syncRequested=false, backupStatus='', draftWrites=Promise.resolve();
let selected=new Set(), search='', statusFilter='', dialogState={}, toastTimer;
const modal=$('#modal');
try {lang=localStorage.getItem('sv-language')||'en';} catch {}
if (!['en','te','hi','ta','kn'].includes(lang)) lang='en';
try {sample=JSON.parse(sessionStorage.getItem('sv-example-events')||'null')||sampleEvents();} catch {sample=sampleEvents();}
events=sample;
const rows=()=>foldLedger(events);
const filtered=()=>rows().filter(r=>inPeriod(r.date,period));
const t=k=>words(lang,k);
const cash=n=>money(n,lang);
const esc=html;
const btn=(action,label,kind='secondary',glyph='',attrs='')=>'<button type="button" class="button '+kind+'" data-action="'+action+'" '+attrs+'>'+(glyph?icon(glyph):'')+esc(label)+'</button>';
const badgeKey={'Paid in full':'full','Part paid':'partial','Unpaid':'unpaid','Overdue':'overdue','Review':'review'};
const badge=r=>{const key=badgeKey[statusOf(r)];return '<span class="badge '+key+'">'+esc(t(key))+'</span>';};
const attr=id=>'data-id="'+esc(id)+'"';
const field=(name,label,value,type='text',extra='')=>'<label>'+esc(label)+'<input type="'+type+'" name="'+name+'" value="'+esc(value??'')+'" '+extra+'></label>';
const getRow=id=>rows().find(r=>r.id===id);

function toast(message) {
  clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').hidden=false;
  toastTimer=setTimeout(()=>$('#toast').hidden=true,3700);
}
function stageModal(title,body,glyph='notebook-text') {
  $('#modal-inner').innerHTML='<div class="dialog-body"><div class="dialog-head"><span class="dialog-icon">'+icon(glyph)+'</span><h2 id="modal-title">'+esc(title)+'</h2>'+
    '<button class="icon-btn close" data-action="close" aria-label="Close">'+icon('x')+'</button></div>'+body+'<p class="error" id="modal-error" role="alert"></p></div>';
  if(!modal.open)modal.showModal();
}
function setLang(code) {
  lang=code;try{localStorage.setItem('sv-language',code);}catch{}
  render();voice.refresh();
}
function switchPage(name) {
  if (!nav.some(([key])=>key===name)) name='overview';
  page=name;
  if (location.hash!=='#'+name) history.replaceState(null,'','#'+name);
  render();
}
function person(r) {
  const tone=[...r.employer].reduce((a,c)=>a+c.codePointAt(0),0)%3;
  return '<div class="person-cell"><span aria-hidden="true" class="avatar c'+tone+'">'+esc([...r.employer][0])+'</span><div>'+
    '<button class="record-link" data-action="detail" '+attr(r.id)+'>'+esc(r.employer)+'</button><small>'+esc(r.site || shortDate(r.date,lang))+'</small></div></div>';
}
function table(list,checks=false) {
  if (!list.length) return '<p class="empty">'+esc(t('empty'))+'</p>';
  const heads=(checks?'<th><input id="all-check" type="checkbox" aria-label="Select all visible records" '+(list.every(r=>selected.has(r.id))?'checked':'')+'></th>':'')+
    '<th>'+esc(t('employer'))+'</th><th data-col="date">'+esc(t('date'))+'</th><th data-col="hours" class="num">'+esc(t('hours'))+'</th>'+
    '<th class="num">'+esc(t('earnedShort'))+'</th><th data-col="paid" class="num">'+esc(t('paidShort'))+'</th><th class="num">'+esc(t('balanceShort'))+'</th><th>'+esc(t('status'))+'</th>';
  return '<div class="table-wrap"><table class="ledger-table"><thead><tr>'+heads+'</tr></thead><tbody>'+list.map(r=>'<tr>'+
    (checks?'<td><input type="checkbox" data-select="'+esc(r.id)+'" aria-label="'+esc(r.employer+' '+r.date)+'" '+(selected.has(r.id)?'checked':'')+'></td>':'')+
    '<td>'+person(r)+'</td><td data-col="date">'+shortDate(r.date,lang)+'</td><td class="num" data-col="hours">'+(r.hours+r.overtimeHours)+'</td>'+
    '<td class="num">'+cash(r.earned)+'</td><td class="num" data-col="paid">'+cash(r.paid)+'</td><td class="num"><b>'+cash(r.balance)+'</b></td><td>'+badge(r)+'</td></tr>').join('')+'</tbody></table></div>';
}
function metric(label,n,glyph,tone) {
  return '<div class="metric"><div class="metric-top"><span>'+esc(t(label))+'</span><i aria-hidden="true" class="round-icon '+tone+' icon-'+glyph+'"></i></div><strong>'+esc(n)+'</strong></div>';
}
function overview() {
  const list=filtered(),s=stats(list),pct=s.earned?Math.min(100,Math.round(s.paid*100/s.earned)):0;
  return '<div class="overview-grid"><section class="voice-card"><img src="assets/worker.webp" width="720" height="720" alt=""/><div class="voice-copy">'+
    '<div class="kicker">'+icon('audio-lines')+esc(t('voiceNotebook'))+'</div><h2>'+esc(t('voiceHeadline'))+'</h2><p>'+esc(t('voiceIntro'))+'</p>'+
    '<div class="action-row">'+btn('speak',t('speak'),'primary','mic')+'<button class="link-button" data-action="text">'+esc(t('useText'))+'</button></div></div>'+
    (config.regionalClips?.te?.includes('work')?'<button class="telugu-demo" data-action="telugu">'+icon('play')+' తెలుగు demo</button>':'')+'</section>'+
    '<section class="balance-card"><div class="balance-top"><span>'+esc(t('balance'))+'</span>'+icon('wallet')+'</div><strong class="balance-number">'+cash(s.balance)+'</strong>'+
    '<div><div class="progress-track" role="progressbar" aria-label="'+esc(t('progress'))+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'"><span style="width:'+pct+'%"></span></div>'+
    '<div class="progress-caption"><strong>'+pct+'%</strong><span>'+esc(t('ofEarned'))+'</span></div></div></section></div>'+
    '<div class="metrics">'+metric('earned',cash(s.earned),'banknote','')+metric('paid',cash(s.paid),'hand-coins','ochre')+metric('days',s.days,'calendar-check','clay')+'</div>'+
    '<section class="panel"><div class="section-heading"><h2>'+esc(t('recent'))+'</h2><button class="link-button" data-action="records">'+esc(t('viewAll'))+'</button></div>'+table(list.slice(0,5))+'</section>';
}
function recordList() {
  const term=search.trim().toLocaleLowerCase();
  return filtered().filter(r=>(!term || (r.employer+' '+r.site).toLocaleLowerCase().includes(term)) &&
    (!statusFilter || statusOf(r)===statusFilter));
}
function recordsView() {
  const opts=Object.keys(badgeKey).map(s=>'<option '+(statusFilter===s?'selected':'')+' value="'+esc(s)+'">'+esc(t(badgeKey[s]))+'</option>').join('');
  return '<section class="panel"><div class="section-heading"><h2>'+esc(t('records'))+'</h2>'+btn('new',t('work'),'primary','plus')+'</div>'+
    '<div class="filters"><input type="search" id="search" maxlength="100" value="'+esc(search)+'" aria-label="'+esc(t('search'))+'" placeholder="'+esc(t('search'))+'">'+
    '<div class="select-wrap"><select id="status-filter" aria-label="'+esc(t('status'))+'"><option value="">'+esc(t('allStatus'))+'</option>'+opts+'</select></div></div>'+
    '<div id="record-list">'+table(recordList())+'</div></section>';
}
function remindersView() {
  const list=filtered().filter(r=>r.balance>0 || statusOf(r)==='Review').sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
  return '<section class="panel"><div class="section-heading"><h2>'+esc(t('reminders'))+'</h2><span class="muted">'+cash(stats(list).balance)+'</span></div>'+
    (list.length?list.map(r=>'<div class="list-item"><div>'+person(r)+'<p>'+esc(r.due?t('dueLabel')+' '+shortDate(r.due,lang):t('noDue'))+' · '+esc(shortDate(r.date,lang))+'</p></div>'+
    '<div>'+badge(r)+' <b class="amount">'+cash(r.balance)+'</b></div><div class="controls">'+(r.balance?btn('pay',t('payment'),'secondary','plus',attr(r.id)):'')+
    btn('remind','Prepare reminder','secondary','message-circle',attr(r.id))+'</div></div>').join(''):'<p class="empty">'+esc(t('noReminders'))+'</p>')+'</section>';
}
function reportsView() {
  const list=filtered(), count=list.filter(r=>selected.has(r.id)).length;
  return '<section class="panel"><div class="section-heading"><div><h2>'+esc(t('reportTitle'))+'</h2><p>'+esc(t('reportIntro'))+'</p></div></div>'+
    table(list,true)+'<div class="report-bottom"><span>'+count+' / '+list.length+'</span><div class="controls">'+
    btn('export',t('download'),'primary','download',!count?'disabled':'')+btn('share',t('share'),'secondary','share-2',!count?'disabled':'')+'</div></div></section>';
}
function render() {
  document.documentElement.lang=localeOf(lang);$('#language').value=lang;
  document.querySelectorAll('[data-t]').forEach(el=>{el.textContent=t(el.dataset.t);});
  document.querySelectorAll('[data-placeholder]').forEach(el=>el.setAttribute('placeholder',t(el.dataset.placeholder)));
  $('#navigation').innerHTML=nav.map(([k,i])=>'<a href="#'+k+'" class="nav-item" data-page="'+k+'" '+(k===page?'aria-current="page"':'')+'>'+icon(i)+'<span>'+esc(t(k))+'</span></a>').join('');
  $('#today').textContent=new Intl.DateTimeFormat(localeOf(lang),{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date());
  $('#page-title').textContent=t(page); $('#period').innerHTML=['all','today','week','lastWeek','month'].map(k=>'<option value="'+k+'" '+(k===period?'selected':'')+'>'+esc(t(k))+'</option>').join('');
  $('#vault-switch').innerHTML=icon(personal?'lock-keyhole':'layers')+esc(t(personal?'personal':'sample'))+icon('chevron-down');
  $('#sync-label').textContent=!navigator.onLine?t('offline'):(personal?backupStatus:'');
  $('#view').innerHTML=({overview,records:recordsView,reminders:remindersView,reports:reportsView}[page]||overview)();
}
function workForm(fields={},editId=null,parent=null) {
  dialogState={type:'form',editId,parent};
  stageModal(t(editId?'edit':'form'),'<form id="work-form"><div class="field-grid">'+
    field('employer',t('employer'),fields.employer,'text','maxlength="100" required')+
    field('site',t('site'),fields.site,'text','maxlength="140"')+
    field('date',t('date'),fields.date||localDate(),'date','max="'+localDate()+'" required')+
    field('hours',t('hours'),fields.hours,'number','min="0" max="24" step="0.01" required')+
    field('wage',t('wage')+' (₹)',fields.wage,'number','min="0" step="0.01" required')+
    field('received',t('initial')+' (₹)',fields.received,'number','min="0" step="0.01" required')+
    field('overtimeHours',t('otHours'),fields.overtimeHours,'number','min="0" max="24" step="0.01"')+
    field('overtimePay',t('otPay')+' (₹)',fields.overtimePay,'number','min="0" step="0.01"')+
    field('due',t('due'),fields.due,'date')+'</div><div class="action-row" style="margin-top:16px"><button class="button primary" type="submit">'+esc(t('reviewEntry'))+'</button>'+btn('close',t('cancel'))+'</div></form>','notebook-pen');
}
function showDetail(r) {
  if (!r)return;
  const lines=[[t('date'),shortDate(r.date,lang,true)],[t('site'),r.site||'—'],[t('hours'),r.hours],[t('otHours'),r.overtimeHours],
    [t('wage'),cash(r.base)],[t('otPay'),cash(r.extra)],[t('initial'),cash(r.initial)],[t('due'),r.due?shortDate(r.due,lang,true):'—']];
  stageModal(r.employer,'<div class="record-title"><span class="muted">'+esc(t('selfReported'))+'</span>'+badge(r)+'</div>'+
    '<div class="detail-grid">'+[['earnedShort',r.earned],['paidShort',r.paid],['balanceShort',r.balance]].map(([k,v])=>'<div><span>'+esc(t(k))+'</span><strong>'+cash(v)+'</strong></div>').join('')+'</div>'+
    lines.map(([k,v])=>'<div class="detail-line"><span>'+esc(k)+'</span><b>'+esc(v)+'</b></div>').join('')+
    r.payments.map(p=>'<div class="detail-line"><span>'+esc(t('receipt'))+' · '+shortDate(p.date,lang,true)+'</span><b>'+cash(p.amount)+'</b></div>').join('')+
    (r.excess?'<p class="help">Review the amounts. Receipts exceed agreed wages by '+cash(r.excess)+'.</p>':'')+
    (r.changes.length?'<details class="privacy-note"><summary>Correction history ('+r.changes.length+')</summary>'+r.changes.map(c=>'<p>'+esc(new Date(c.at).toLocaleString())+' · '+
      (c.conflict?'Another device changed this shift first. Proposed change was held for review.':'Corrected')+' · '+esc(c.proposed.employer)+' · '+esc(t('wage'))+' '+cash(Math.round(c.proposed.wage*100))+
      ' · '+esc(t('initial'))+' '+cash(Math.round(c.proposed.received*100))+'</p>').join('')+'</details>':'')+
    '<div class="action-row">'+(r.balance?btn('pay',t('payment'),'primary','plus',attr(r.id)):'')+btn('edit-work',t('edit'),'secondary','pencil',attr(r.id))+'</div>');
}
function selectedRows(){return filtered().filter(r=>selected.has(r.id));}
function downloadReport(list) {
  if(!list.length)return toast(t('select'));
  const blob=new Blob([csvReport(list)],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='ShramVaani-'+(personal?'personal':'sample')+'-'+localDate()+'.csv';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(t('download'));
}
function share(list,reminder=false) {
  if(!list.length)return toast(t('select'));
  const prefix=personal?'':'SAMPLE · ';
  const s=stats(list);
  const message=prefix+(reminder?'Payment reminder':'ShramVaani work summary')+'\n'+list.map(r=>
    shortDate(r.date,lang,true)+' · '+r.employer+(r.site?' · '+r.site:'')+'\n'+t('earnedShort')+' '+cash(r.earned)+' · '+t('paidShort')+' '+cash(r.paid)+' · '+t('balanceShort')+' '+cash(r.balance)).join('\n\n')+
    '\n\n'+t('balance')+' '+cash(s.balance)+'\n'+t('selfReported');
  stageModal(reminder?'Review reminder':t('share'),'<p class="help">Only the selected details below will be shared. Choose the recipient in WhatsApp.</p>'+
    '<textarea class="share-text" id="share-text" aria-label="Message to share">'+esc(message)+'</textarea><div class="action-row">'+btn('whatsapp','Open WhatsApp','primary','message-circle')+btn('copy','Copy text','secondary','copy')+'</div>','share-2');
}
function vaultMenu() {
  dialogState={type:'vault'};
  if(personal) {
    stageModal(t('personal'),'<p class="help">Your confirmed entries are encrypted on this device. Anyone with your recovery code can open this ledger.</p>'+
      '<div class="action-row">'+btn('lock','Lock ledger','primary','lock-keyhole')+btn('sample',t('sample'),'secondary','layers')+'</div>','shield-check');
    return;
  }
  stageModal('Choose a ledger','<p class="help">The sample ledger contains six fictional shifts. A new personal ledger starts empty.</p>'+
    '<div class="action-row">'+btn('create',t('consent'),'primary','lock-keyhole')+btn('restore','Open existing ledger','secondary','key-round')+'</div>','layers');
}
function createVaultDialog() {
  dialogState={type:'consent'};
  stageModal(t('consent'),'<p class="help">Save your confirmed work and payment records in an encrypted ledger in this browser. Keep your recovery code private. Lock the ledger when using a shared device.</p>'+
    (config.sync?'<label class="check-row"><input id="backup-opt" type="checkbox" checked> Back up encrypted records to this app’s server</label>':
    '<p class="help">This copy stores records only on this device. Use the Docker app for encrypted server backup.</p>')+
    '<div class="action-row">'+btn('make-code','Agree and create recovery code','primary')+btn('close',t('cancel'))+'</div>','shield-check');
}
function restoreDialog() {
  dialogState={type:'restore'};
  stageModal('Open your ledger','<form id="restore-form"><label class="wide-label">Recovery code<input name="code" type="password" autocomplete="off" spellcheck="false" required placeholder="SV1-…"></label>'+
    '<p class="help">Use the device or backup server where you saved this ledger.</p><button class="button primary" type="submit">Unlock ledger</button></form>','key-round');
}
async function activate(state) {
  await draftWrites;
  const nextEvents=state?await readEvents(state):sample;
  personal=state;events=nextEvents;selected.clear();search='';statusFilter='';backupStatus=state?t('savedHere'):'';
  try{localStorage.setItem('sv-mode',state?'personal':'sample');}catch{}
  voice.reset();if(modal.open)modal.close();switchPage('overview');
  if(state)void sync();
}
async function sync() {
  if(!personal || !navigator.onLine || !config.sync)return;
  if(syncing){syncRequested=true;return;}
  const state=personal;syncing=true;
  try {
    const result=await syncVault(state);
    const updated=await readEvents(state);
    if(personal===state){events=updated;backupStatus=result;render();}
  } catch {if(personal===state){backupStatus='Saved here · backup pending';render();}}
  finally {syncing=false;if(syncRequested){syncRequested=false;void sync();}}
}
async function commit(event) {
  const state=personal;
  if(state) events=await readEvents(state);
  if(events.some(e=>e.id===event.id))return;
  if(event.kind==='payment')makePayment(getRow(event.target),event.data.amount/100,event.data.date);
  if(event.kind==='edit' && getRow(event.target)?.version!==event.data.parent) throw Error('This shift changed. Reopen it before applying a correction.');
  if(state) {
    await saveEvent(state,event);
    const updated=await readEvents(state);if(personal!==state)return;
    events=updated;backupStatus=t('savedHere');
  } else {
    sample=[...sample,event];events=sample;
    try{sessionStorage.setItem('sv-example-events',JSON.stringify(sample));}catch{}
  }
  render();if(state)void sync();
}
const voice=createAssistant({lang:()=>lang,setLang,rows,commit,config:()=>config,personal:()=>!!personal,openForm:workForm,
  overview:()=>switchPage('overview'),draft:async()=>{await draftWrites;return personal?readDraft(personal):sampleDraft;},
  keepDraft:data=>{if(personal){const v=personal;draftWrites=draftWrites.then(()=>storeDraft(v,data)).catch(()=>{});}else sampleDraft=data;},
  report:()=>{switchPage('reports');}, reminders:()=>switchPage('reminders')});

async function perform(action,b) {
  const r=b?.dataset.id?getRow(b.dataset.id):null;
  switch(action) {
    case 'close': modal.close();break;
    case 'speak': await voice.open({listen:true});break;
    case 'text': await voice.open();break;
    case 'telugu': setLang('te');await voice.open({clip:'work'});break;
    case 'new': await voice.open({kind:'work'});break;
    case 'records':switchPage('records');break;
    case 'detail':showDetail(r);break;
    case 'edit-work':if(r){modal.close();workForm(toFields(r),r.id,r.version);}break;
    case 'pay':if(r){if(modal.open)modal.close();await voice.open({kind:'payment',target:r.id,fields:{employer:r.employer}});}break;
    case 'remind':if(r)share([r],true);break;
    case 'export':downloadReport(selectedRows());break;
    case 'share':share(selectedRows());break;
    case 'whatsapp':window.open('https://wa.me/?text='+encodeURIComponent($('#share-text').value),'_blank','noopener,noreferrer');break;
    case 'copy':await navigator.clipboard.writeText($('#share-text').value);toast('Copied');break;
    case 'create':createVaultDialog();break;
    case 'restore':{
      const unlocked=await activeVault();
      if(unlocked)await activate(unlocked);else restoreDialog();break;
    }
    case 'make-code':{
      const syncEnabled=!!$('#backup-opt')?.checked,code=newCode();dialogState={type:'code',code,syncEnabled};
      stageModal('Save your recovery code','<p class="help">Copy this code somewhere private. You’ll need it to unlock your ledger again.</p>'+
        '<p class="recovery-code">'+esc(code)+'</p>'+btn('copy-code','Copy recovery code','secondary','copy')+
        '<label class="check-row"><input id="code-saved" type="checkbox"> I saved my recovery code</label>'+btn('finish-create','Open empty ledger','primary','','disabled'),'key-round');break;
    }
    case 'copy-code':await navigator.clipboard.writeText(dialogState.code);toast('Copied');break;
    case 'finish-create':{
      if(!$('#code-saved')?.checked)return;
      b.disabled=true;const {code,syncEnabled}=dialogState;await activate(await openVault(code,true,syncEnabled));dialogState={};break;
    }
    case 'sample':await activate(null);break;
    case 'lock':await draftWrites;await lockVault();await activate(null);toast('Personal ledger locked');break;
  }
}
document.addEventListener('click',e=>{
  const navLink=e.target.closest('[data-page]');
  if(navLink){e.preventDefault();switchPage(navLink.dataset.page);return;}
  const b=e.target.closest('[data-action]');if(!b)return;
  perform(b.dataset.action,b).catch(err=>{b.disabled=false;if(modal.open)$('#modal-error').textContent=err.message;else toast(err.message);});
});
document.addEventListener('change',e=>{
  if(e.target.id==='language')setLang(e.target.value);
  if(e.target.id==='period'){period=e.target.value;selected.clear();render();}
  if(e.target.id==='status-filter'){statusFilter=e.target.value;$('#record-list').innerHTML=table(recordList());}
  if(e.target.id==='code-saved')$('[data-action="finish-create"]').disabled=!e.target.checked;
  if(e.target.id==='all-check'){filtered().forEach(r=>e.target.checked?selected.add(r.id):selected.delete(r.id));render();}
  if(e.target.hasAttribute('data-select')){const id=e.target.dataset.select;e.target.checked?selected.add(id):selected.delete(id);render();}
});
document.addEventListener('input',e=>{if(e.target.id==='search'){search=e.target.value;$('#record-list').innerHTML=table(recordList());}});
modal.addEventListener('submit',async e=>{
  e.preventDefault();const form=e.target;
  try {
    if(form.id==='work-form'){
      const fields=Object.fromEntries(new FormData(form)),{editId,parent}=dialogState;
      modal.close();await voice.open({kind:'work',fields,editId,parent});
    }
    if(form.id==='restore-form'){
      const code=new FormData(form).get('code');await activate(await openVault(code,false,config.sync));
    }
  }catch(err){if(modal.open)$('#modal-error').textContent=err.message;else toast(err.message);}
});
$('#vault-switch').addEventListener('click',vaultMenu);
window.addEventListener('hashchange',()=>switchPage(location.hash.slice(1)));
async function capabilities() {
  try {const res=await fetch('api/health',{cache:'no-store',signal:AbortSignal.timeout(3500)});
    const info=await res.json();if(info.app==='shramvaani')config=info;}catch{}
  voice.refresh();render();
}
window.addEventListener('online',async()=>{await capabilities();render();sync();});
window.addEventListener('offline',render);
window.addEventListener('focus',()=>{if(personal)void sync();});
setInterval(sync,25000);
switchPage(location.hash.slice(1));
await capabilities();
try {if(localStorage.getItem('sv-mode')==='personal'){const state=await activeVault();if(state)await activate(state);}}catch{toast('Open your personal ledger to recover it.');}
if('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(()=>{});
