// Demo booking system for the AI booking assistant.
// Stands in for a client's real booking system: the n8n agent calls this API.
// No dependencies. Run: node booking-api.js   (port 3001, or set PORT)
// Open http://127.0.0.1:3001/ for the owner dashboard (bookings + handover requests).

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3001);
const BUSINESS_FILE = path.join(__dirname, 'business.json');
const DATA_FILE = path.join(__dirname, 'data.json');
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const loadBusiness = () => JSON.parse(fs.readFileSync(BUSINESS_FILE, 'utf8'));
const loadData = () => {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
  catch { return { bookings: [], handovers: [] }; }
};
const saveData = (d) => fs.writeFileSync(DATA_FILE, JSON.stringify(d, null, 2));

const pad = (n) => String(n).padStart(2, '0');
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const toHHMM = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

// Local "now" in the business's time zone.
function localNow(biz) {
  const d = new Date(Date.now() + biz.timezone_offset_hours * 3600e3);
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
    weekday: DAYS[d.getUTCDay()],
  };
}

function weekdayOf(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  return isNaN(d) ? null : DAYS[d.getUTCDay()];
}

function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function findService(biz, name) {
  if (!name) return null;
  const q = String(name).trim().toLowerCase();
  return biz.services.find((s) => s.name.toLowerCase() === q || s.name_ar === name.trim())
    || biz.services.find((s) => s.name.toLowerCase().includes(q) || q.includes(s.name.toLowerCase()) || (s.name_ar && (s.name_ar.includes(name.trim()) || name.includes(s.name_ar))));
}

// Accepts "18:30", "6:30 pm", "٦:٣٠", "6.30", "6". Without am/pm, an hour that falls
// outside working hours is read as the evening hour if that one is inside (6:30 -> 18:30).
function normalizeTime(t, hours) {
  let s = String(t || '').trim()
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/\s*(ص|صباحا|صباحاً)$/, ' am').replace(/\s*(م|مساء|مساءً)$/, ' pm')
    .replace('.', ':');
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(am|pm|a\.m\.|p\.m\.)?$/i);
  if (!m) return null;
  let h = Number(m[1]); const min = Number(m[2] || 0); const ap = (m[3] || '').toLowerCase().replace(/\./g, '');
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  if (!ap && hours && h < 12) {
    const inside = (x) => x * 60 + min >= toMin(hours[0]) && x * 60 + min < toMin(hours[1]);
    if (!inside(h) && inside(h + 12)) h += 12;
  }
  return `${pad(h)}:${pad(min)}`;
}

const to12h = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`; };

// Free start times for a service on a date.
function freeSlots(biz, data, date, service) {
  const weekday = weekdayOf(date);
  if (!weekday) return { error: 'Invalid date. Use YYYY-MM-DD.' };
  const hours = biz.working_hours[weekday];
  if (!hours) return { date, weekday, open: false, slots: [], message: `The clinic is closed on ${weekday}.` };
  const now = localNow(biz);
  if (date < now.date) return { date, weekday, open: false, slots: [], message: 'That date is in the past.' };
  const dur = service.minutes;
  const taken = data.bookings.filter((b) => b.date === date && b.status === 'confirmed')
    .map((b) => [toMin(b.time), toMin(b.time) + b.minutes]);
  const slots = [];
  for (let t = toMin(hours[0]); t + dur <= toMin(hours[1]); t += biz.slot_minutes) {
    if (date === now.date && t <= toMin(now.time)) continue;
    if (taken.some(([s, e]) => t < e && t + dur > s)) continue;
    slots.push(toHHMM(t));
  }
  return { date, weekday, open: true, service: service.name, slots };
}

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(type === 'application/json' ? JSON.stringify(body, null, 2) : body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      if (!raw) return resolve({});
      try { return resolve(JSON.parse(raw)); } catch { /* fall through */ }
      resolve(Object.fromEntries(new URLSearchParams(raw)));
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const biz = loadBusiness();
  const data = loadData();
  const log = (msg) => console.log(new Date().toISOString(), req.method, url.pathname, msg || '');

  try {
    if (req.method === 'OPTIONS') return send(res, 204, {});

    // Business info + calendar context for the assistant.
    if (req.method === 'GET' && url.pathname === '/api/info') {
      const now = localNow(biz);
      const next7 = Array.from({ length: 7 }, (_, i) => {
        const date = addDays(now.date, i);
        const wd = weekdayOf(date);
        const h = biz.working_hours[wd];
        return { date, weekday: wd, label: i === 0 ? 'today' : i === 1 ? 'tomorrow' : '', hours: h ? `${h[0]}-${h[1]}` : 'closed' };
      });
      log();
      return send(res, 200, { ...biz, now, next_7_days: next7 });
    }

    if (req.method === 'GET' && url.pathname === '/api/availability') {
      const service = findService(biz, url.searchParams.get('service')) || biz.services[0];
      const date = (url.searchParams.get('date') || '').trim();
      const r = freeSlots(biz, data, date, service);
      const asked = url.searchParams.get('time');
      if (r.open && asked && asked.trim()) {
        const t = normalizeTime(asked, biz.working_hours[r.weekday]);
        r.requested_time = t;
        r.requested_time_available = !!t && r.slots.includes(t);
        if (!r.requested_time_available && t) {
          // Nearest free times to what the customer asked for.
          r.closest_free_times = [...r.slots].sort((a, b) => Math.abs(toMin(a) - toMin(t)) - Math.abs(toMin(b) - toMin(t))).slice(0, 4).sort();
        }
      }
      if (r.slots) {
        r.total_free = r.slots.length;
        r.slots = r.slots.map((s) => `${s} (${to12h(s)})`);
      }
      log(`${date} ${service.name} time=${asked || '-'} -> ${r.total_free || 0} free${r.requested_time ? `, ${r.requested_time} ${r.requested_time_available ? 'free' : 'taken'}` : ''}`);
      return send(res, r.error ? 400 : 200, r);
    }

    if (req.method === 'POST' && url.pathname === '/api/bookings') {
      const b = await readBody(req);
      const service = findService(biz, b.service);
      const date = String(b.date || '').trim();
      const time = normalizeTime(b.time, biz.working_hours[weekdayOf(date)]);
      const problems = [];
      if (!b.name || String(b.name).trim().length < 2) problems.push('customer name is missing');
      if (!b.phone || String(b.phone).replace(/\D/g, '').length < 9) problems.push('a valid phone number is missing');
      if (!service) problems.push(`unknown service "${b.service}". Services: ${biz.services.map((s) => s.name).join(', ')}`);
      if (!time) problems.push('time is missing or invalid (use HH:MM)');
      if (problems.length) { log('rejected: ' + problems.join('; ')); return send(res, 400, { success: false, problems }); }
      const avail = freeSlots(biz, data, date, service);
      if (avail.error || !avail.slots.includes(time)) {
        log(`slot not free ${date} ${time}`);
        return send(res, 409, { success: false, message: avail.error || avail.message || `${time} is not available on ${date}.`, available_slots: (avail.slots || []).slice(0, 8) });
      }
      const booking = {
        id: 'BK' + String(1000 + data.bookings.length + 1),
        name: String(b.name).trim(), phone: String(b.phone).trim(),
        service: service.name, price_sar: service.price_sar, minutes: service.minutes,
        date, weekday: avail.weekday, time, status: 'confirmed', created_at: new Date().toISOString(),
      };
      data.bookings.push(booking); saveData(data);
      log(`booked ${booking.id}`);
      return send(res, 201, { success: true, booking });
    }

    if (req.method === 'POST' && url.pathname === '/api/handover') {
      const b = await readBody(req);
      const h = { id: 'HO' + String(100 + data.handovers.length + 1), name: b.name || '', phone: b.phone || '', reason: b.reason || '', created_at: new Date().toISOString() };
      data.handovers.push(h); saveData(data);
      log(`handover ${h.id}`);
      return send(res, 201, { success: true, message: 'A staff member has been notified and will contact the customer soon.', request: h });
    }

    if (req.method === 'GET' && url.pathname === '/api/bookings') return send(res, 200, data);

    if (req.method === 'POST' && url.pathname === '/api/reset') {
      saveData({ bookings: [], handovers: [] }); log(); return send(res, 200, { success: true });
    }

    if (req.method === 'GET' && url.pathname === '/') return send(res, 200, dashboardHtml(biz), 'text/html');

    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: e.message });
  }
});

function dashboardHtml(biz) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${biz.name} - Bookings</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{font-family:system-ui,Segoe UI,sans-serif;margin:0;background:#f5f6f8;color:#1d2330}
header{background:#14532d;color:#fff;padding:18px 28px}header h1{margin:0;font-size:20px}header p{margin:4px 0 0;opacity:.8;font-size:13px}
main{padding:24px 28px;max-width:1100px}h2{font-size:16px;margin:24px 0 10px}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 3px #0001}
th,td{text-align:left;padding:10px 12px;border-bottom:1px solid #eee;font-size:14px}th{background:#fafafa;font-weight:600}
.empty{color:#888;padding:16px;background:#fff;border-radius:8px}.stats{display:flex;gap:12px}
.stat{background:#fff;padding:14px 18px;border-radius:8px;box-shadow:0 1px 3px #0001;min-width:140px}.stat b{font-size:24px;display:block}
button{margin-top:28px;background:#fff;border:1px solid #ccc;padding:8px 14px;border-radius:6px;cursor:pointer}
</style></head><body>
<header><h1>${biz.name} · ${biz.name_ar}</h1><p>Bookings made by the AI assistant (updates live)</p></header>
<main>
<div class="stats"><div class="stat"><b id="nb">0</b>Bookings</div><div class="stat"><b id="rev">0</b>SAR booked</div><div class="stat"><b id="nh">0</b>Need a human</div></div>
<h2>Appointments</h2><div id="bk"></div>
<h2>Handover requests (customer needs a staff member)</h2><div id="ho"></div>
<button onclick="if(confirm('Clear all demo data?'))fetch('/api/reset',{method:'POST'}).then(load)">Reset demo data</button>
</main>
<script>
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function table(rows,cols){if(!rows.length)return '<div class="empty">Nothing yet.</div>';
return '<table><tr>'+cols.map(c=>'<th>'+c[0]+'</th>').join('')+'</tr>'+rows.map(r=>'<tr>'+cols.map(c=>'<td>'+esc(r[c[1]])+'</td>').join('')+'</tr>').join('')+'</table>';}
async function load(){const d=await (await fetch('/api/bookings')).json();
const b=[...d.bookings].reverse(),h=[...d.handovers].reverse();
nb.textContent=b.length;rev.textContent=b.reduce((s,x)=>s+(x.price_sar||0),0);nh.textContent=h.length;
bk.innerHTML=table(b,[['ID','id'],['Name','name'],['Phone','phone'],['Service','service'],['Day','weekday'],['Date','date'],['Time','time'],['Price (SAR)','price_sar']]);
ho.innerHTML=table(h,[['ID','id'],['Name','name'],['Phone','phone'],['Reason','reason'],['When','created_at']]);}
load();setInterval(load,3000);
</script></body></html>`;
}

server.listen(PORT, '127.0.0.1', () => console.log(`Booking API + dashboard: http://127.0.0.1:${PORT}/`));
