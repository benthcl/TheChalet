// Dates are 'YYYY-MM-DD' strings in local time. Also small text helpers shared by the pages.
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

export function toDate(iso) {
    const [y, m, d] = String(iso).split('-').map(Number);
    return new Date(y, m - 1, d);
}

export function toIso(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function today() {
    return toIso(new Date());
}

export function shiftDays(iso, days) {
    const date = toDate(iso);
    date.setDate(date.getDate() + days);
    return toIso(date);
}

export function daysBetween(startIso, endIso) {
    return Math.round((toDate(endIso) - toDate(startIso)) / 86400000);
}

export function format(iso, options) {
    return toDate(iso).toLocaleDateString('en-GB', options).replace(',', '');
}

/** "Sunday 27 to Wednesday 30 December" */
export function longRange(startIso, endIso) {
    const full = { weekday: 'long', day: 'numeric', month: 'long' };
    if (startIso === endIso) return format(startIso, full);
    const sameMonth = startIso.slice(0, 7) === endIso.slice(0, 7);
    // Weekday and day are joined by hand: without a month, browsers print "27 Sunday".
    const start = sameMonth
        ? `${format(startIso, { weekday: 'long' })} ${toDate(startIso).getDate()}`
        : format(startIso, full);
    return `${start} to ${format(endIso, full)}`;
}

/** "27 to 30 Dec"; pass 'long' for "27 to 30 December" */
export function shortRange(startIso, endIso, month = 'short') {
    const withMonth = { day: 'numeric', month };
    if (startIso === endIso) return format(startIso, withMonth);
    const start = startIso.slice(0, 7) === endIso.slice(0, 7)
        ? toDate(startIso).getDate()
        : format(startIso, withMonth);
    return `${start} to ${format(endIso, withMonth)}`;
}

/** 3 → "Three", 40 → "40" */
export function numberWord(n) {
    return WORDS[n] || String(n);
}

/** "Three nights", "One night", "Day trip" */
export function nightsText(startIso, endIso) {
    const n = daysBetween(startIso, endIso);
    if (n < 1) return 'Day trip';
    return `${numberWord(n)} night${n === 1 ? '' : 's'}`;
}

/** ['Milk','Logs','Matches'] → "Milk, logs and matches" */
export function sentenceList(labels) {
    const items = labels.map((label, i) => (i ? label.toLowerCase() : label));
    return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
