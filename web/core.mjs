const MAX_PAISE = 100_000_000_00;

export function localDate(day = new Date()) {
  return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'),
    String(day.getDate()).padStart(2, '0')].join('-');
}

export function dayOffset(offset, base = new Date()) {
  const date = new Date(base);
  date.setDate(date.getDate() + offset);
  return localDate(date);
}

export function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(value + 'T12:00:00');
  return !Number.isNaN(+date) && localDate(date) === value;
}

export function inPeriod(value, period, today = localDate()) {
  if (!validDate(value)) return false;
  if (period === 'today') return value === today;
  if (period === 'month') return value.slice(0, 7) === today.slice(0, 7) && value <= today;
  if (period === 'week' || period === 'lastWeek') {
    const at = new Date(today + 'T12:00:00');
    const monday = -((at.getDay() + 6) % 7);
    const start = monday - (period === 'lastWeek' ? 7 : 0);
    return value >= dayOffset(start, at) && value <= (period === 'week' ? today : dayOffset(start + 6, at));
  }
  return true;
}

export function money(paise, lang = 'en') {
  return new Intl.NumberFormat(lang + '-IN', {style: 'currency', currency: 'INR',
    minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2}).format(paise / 100);
}

export function shortDate(iso, lang = 'en', year = false) {
  if (!validDate(iso)) return '—';
  return new Intl.DateTimeFormat(lang + '-IN', {day: 'numeric', month: 'short',
    ...(year ? {year: 'numeric'} : {})}).format(new Date(iso + 'T12:00:00'));
}

export function toPaise(value) {
  if (value === undefined || value === null || value === '') throw Error('Enter an amount, including zero if unpaid.');
  const clean = String(value).replace(/[₹,\s]/g, '');
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(clean)) throw Error('Use a positive rupee amount or zero, with up to two decimal places.');
  const [whole, fraction = ''] = clean.split('.');
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (result > MAX_PAISE) throw Error('Please check this unusually large amount.');
  return result;
}

function hoursValue(value, optional = false) {
  if (value === '' || value == null) {
    if (optional) return 0;
    throw Error('How many regular hours did you work?');
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 24) throw Error('Hours must be between 0 and 24.');
  return n;
}

export function workData(fields, today = localDate()) {
  const employer = String(fields.employer || '').trim();
  const site = String(fields.site || '').trim();
  if (!employer || employer.length > 100 || site.length > 140) throw Error('Enter a short employer or contractor name.');
  const date = fields.date || today;
  const due = fields.due || '';
  if (!validDate(date) || date > today) throw Error('Choose a valid work date on or before today.');
  if (due && (!validDate(due) || due < date)) throw Error('Payment due date must be on or after the shift.');
  const hours = hoursValue(fields.hours), overtimeHours = hoursValue(fields.overtimeHours, true);
  if (hours + overtimeHours <= 0 || hours + overtimeHours > 24) throw Error('The total shift must be longer than zero and at most 24 hours.');
  const base = toPaise(fields.wage), initial = toPaise(fields.received);
  if (overtimeHours && (fields.overtimePay === '' || fields.overtimePay == null)) throw Error('Enter the extra amount agreed for overtime, including zero if unpaid.');
  const extra = toPaise(fields.overtimePay || 0);
  if (base + extra === 0) throw Error('Enter the wages agreed for this shift.');
  return {employer, site, date, due, hours, overtimeHours, base, extra, initial};
}

export function toFields(data) {
  return {employer: data.employer, site: data.site, date: data.date, due: data.due,
    hours: data.hours, overtimeHours: data.overtimeHours, wage: data.base / 100,
    overtimePay: data.extra / 100, received: data.initial / 100};
}

export function eventOf(kind, data, target) {
  return {id: crypto.randomUUID(), at: new Date().toISOString(), kind, data, ...(target ? {target} : {})};
}

export function foldLedger(events) {
  const unique = new Map(events.map(e => [e.id, e]));
  const ordered = [...unique.values()].sort((a,b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const shifts = new Map();
  for (const e of ordered) {
    if (e.kind === 'work') shifts.set(e.id, {id: e.id, ...e.data, changes: [], payments: [], version: e.id});
  }
  for (const e of ordered) {
    const row = shifts.get(e.target);
    if (!row) continue;
    if (e.kind === 'edit') {
      // Two offline editors may start from the same version. Keep both in the audit trail.
      const conflict = !!e.data.parent && row.version !== e.data.parent;
      row.changes.push({at: e.at, previous: toFields(row), proposed: toFields(e.data), conflict});
      if (!conflict) Object.assign(row, e.data, {version: e.id});
    }
    if (e.kind === 'payment') row.payments.push({id: e.id, ...e.data});
  }
  return [...shifts.values()].map(r => {
    const earned = r.base + r.extra;
    const paid = r.initial + r.payments.reduce((s,p) => s + p.amount, 0);
    return {...r, earned, paid, balance: Math.max(0, earned - paid), excess: Math.max(0, paid - earned)};
  }).sort((a,b) => b.date.localeCompare(a.date) || a.employer.localeCompare(b.employer) || a.id.localeCompare(b.id));
}

export function stats(rows) {
  const acc = {earned: 0, paid: 0, balance: 0, excess: 0, days: new Set(), hours: 0};
  for (const r of rows) {
    for (const key of ['earned','paid','balance','excess']) acc[key] += r[key];
    acc.days.add(r.date);
    acc.hours += r.hours + r.overtimeHours;
  }
  return {...acc, days: acc.days.size};
}

export function receivedDuring(rows, period) {
  return rows.reduce((sum,r) => sum + (inPeriod(r.date, period) ? r.initial : 0) +
    r.payments.filter(p => inPeriod(p.date, period)).reduce((n,p) => n + p.amount, 0), 0);
}

export function statusOf(row, today = localDate()) {
  if (row.changes.some(c => c.conflict) || row.excess) return 'Review';
  if (!row.balance) return 'Paid in full';
  if (row.due && row.due < today) return 'Overdue';
  return row.paid ? 'Part paid' : 'Unpaid';
}

export function makePayment(row, rupees, date = localDate()) {
  if (!row) throw Error('Select a work record first.');
  const amount = toPaise(rupees);
  if (!amount || amount > row.balance) throw Error('Enter a payment greater than zero and no more than the open balance.');
  if (!validDate(date) || date < row.date || date > localDate()) throw Error('Choose a payment date between the shift and today.');
  return {amount, date};
}

export function sampleEvents() {
  const people = [['Ramesh','Madhapur site'],['Lakshmi','Kondapur homes'],['Ramesh','Madhapur site'],
    ['Suresh','Market yard'],['Lakshmi','Kondapur homes'],['Ramesh','Madhapur site']];
  return people.map(([employer,site], n) => eventOf('work', workData({employer, site, date: dayOffset(-n),
    due: dayOffset(3-n), hours: 8, wage: 700, received: 400})));
}

export function csvReport(rows) {
  const header = ['Work date','Employer','Work location','Regular hours','Overtime hours','Base wage INR',
    'Overtime pay INR','Earned INR','Received on shift INR','Later payments (date and INR)',
    'Total received INR','Outstanding INR','Excess received INR','Due date','Status','Source'];
  const quote = value => {
    let text = String(value ?? '');
    if (/^[\s]*[=+@\-\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"','""') + '"';
  };
  const lines = rows.map(r => [r.date,r.employer,r.site,r.hours,r.overtimeHours,(r.base/100).toFixed(2),
    (r.extra/100).toFixed(2),(r.earned/100).toFixed(2),(r.initial/100).toFixed(2),
    r.payments.map(p => p.date + ' ₹' + (p.amount/100).toFixed(2)).join(' | '),(r.paid/100).toFixed(2),
    (r.balance/100).toFixed(2),(r.excess/100).toFixed(2),r.due,statusOf(r),'Worker-reported']);
  return '\uFEFF' + [header, ...lines].map(values => values.map(quote).join(',')).join('\r\n');
}
