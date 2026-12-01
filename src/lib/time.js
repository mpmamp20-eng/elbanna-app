const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });
const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false });
const today = () => fmt.format(new Date());
const dayOf = (d) => fmt.format(d);
const minutesOf = (d) => { const [h, m] = hm.format(d).split(':').map(Number); return (h % 24) * 60 + m; };
const hhmmToMin = (s) => { const [h, m] = String(s || '00:00').split(':').map(Number); return h * 60 + (m || 0); };
const month = () => today().slice(0, 7);
const dow = (day) => new Date(day + 'T12:00:00Z').getUTCDay(); // 0 Sun .. 5 Fri
const daysInMonth = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate(); };
module.exports = { today, dayOf, minutesOf, hhmmToMin, month, dow, daysInMonth };
