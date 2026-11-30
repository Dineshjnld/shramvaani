import test from 'node:test';
import assert from 'node:assert/strict';
import {workData, eventOf, foldLedger, stats, toPaise, makePayment, sampleEvents, csvReport, inPeriod, localDate, statusOf} from '../web/core.mjs';

const shift = (override={}) => eventOf('work',workData({date:localDate(),employer:'Ravi',hours:8,wage:700,received:400,...override}));
test('six sample shifts reproduce the pitch dashboard',()=>{
  const s=stats(foldLedger(sampleEvents()));
  assert.deepEqual([s.earned,s.paid,s.balance,s.days],[420000,240000,180000,6]);
});
test('late payments are idempotent and balances use integer paise',()=>{
  const w=shift({wage:'700.05',received:'400.01'});
  const p=eventOf('payment',makePayment(foldLedger([w])[0],200),w.id);
  const [row]=foldLedger([p,w,p,w]);
  assert.deepEqual([row.earned,row.paid,row.balance],[70005,60001,10004]);
  assert.equal(toPaise('1,234.56'),123456);
  for (const v of ['1.009','-10','','abc'])assert.throws(()=>toPaise(v));
});
test('a correction keeps later payments and holds conflicting offline corrections for review',()=>{
  const w=shift(), data={...w.data,initial:50000,parent:w.id};
  const update={...eventOf('edit',data,w.id),at:'2100-01-01'};
  const other={...eventOf('edit',{...data,initial:60000},w.id),at:'2100-01-02'};
  const p=eventOf('payment',{date:localDate(),amount:10000},w.id);
  const [row]=foldLedger([w,update,other,p]);
  assert.equal(row.balance,10000);assert.equal(row.changes.length,2);assert.equal(statusOf(row),'Review');
});
test('separate concurrent receipts surface excess and preserve both receipts',()=>{
  const w=shift(), payments=[1,2].map(()=>eventOf('payment',{date:localDate(),amount:20000},w.id));
  const [r]=foldLedger([w,...payments]);assert.equal(r.excess,10000);assert.equal(r.balance,0);
  assert.equal(statusOf(r),'Review');
});
test('weekday boundaries, custom due dates, overtime, and partial receipts',()=>{
  assert.equal(inPeriod('2026-11-29','lastWeek','2026-11-30'),true);
  assert.equal(inPeriod('2026-11-30','lastWeek','2026-11-30'),false);
  const row=foldLedger([shift({overtimeHours:1,overtimePay:87.5})])[0];
  assert.equal(row.earned,78750);assert.throws(()=>makePayment(row,400));
  assert.throws(()=>shift({hours:24,overtimeHours:2,overtimePay:10}));
  assert.throws(()=>shift({overtimeHours:1}));assert.throws(()=>shift({date:'2024-02-30'}));
});
test('reports escape formula-shaped names and include individual receipts',()=>{
  const w=shift({employer:'=formula',site:'A, "B"'}), p=eventOf('payment',{date:localDate(),amount:20000},w.id);
  const csv=csvReport(foldLedger([w,p]));
  assert.match(csv,/"'=formula"/);assert.match(csv,/"A, ""B"""/);
  assert.match(csv,/200\.00/);assert.match(csv,/Worker-reported/);
});
