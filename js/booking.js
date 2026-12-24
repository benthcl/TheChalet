// "When would you like to come?" on Home: tap an arrival day, then a departure day.
import { familyName, canonicalFamilyEmail } from './config.js';
import { nightsBetween, todayLocalIso } from './emailTemplate.js';
import { openBookingForm } from './calendar.js';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

let myEmail = '';
let bookings = null; // null until the first load
let month = '';      // YYYY-MM on screen
let start = '';
let end = '';

const el = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');

function toDate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d || 1);
}

function format(iso, options) {
    return toDate(iso).toLocaleDateString('en-GB', options);
}

/** "Fri 8 Jan" */
export function formatDay(iso) {
    return format(iso, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
}

/** "Fri 8 Jan to Sun 10 Jan" */
export function formatStay(startIso, endIso) {
    return startIso === endIso ? formatDay(startIso) : `${formatDay(startIso)} to ${formatDay(endIso)}`;
}

export function isMine(booking, email) {
    return canonicalFamilyEmail(booking.userEmail) === canonicalFamilyEmail(email);
}

function overlapping(from, to) {
    return (bookings || [])
        .filter(b => b.startDate <= to && b.endDate >= from)
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

function tripName(booking) {
    return booking.title || familyName(booking.userEmail);
}

function shiftMonth(by) {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + by, 1);
    month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    render();
}

function pickDay(iso) {
    if (iso === start && !end) start = '';
    else if (!start || end || iso < start) { start = iso; end = ''; }
    else end = iso;
    render();
    // The grid was rebuilt, so put keyboard focus back on the same day.
    document.querySelector(`#picker-grid [data-date="${iso}"]`)?.focus();
}

function dayButton(iso, today) {
    const there = overlapping(iso, iso);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'picker-day';
    btn.dataset.date = iso;
    btn.textContent = String(Number(iso.slice(8)));
    btn.disabled = iso < today;
    btn.classList.toggle('is-today', iso === today);
    btn.classList.toggle('is-visited', there.length > 0);

    const chosen = iso === start || iso === end;
    btn.classList.toggle('is-chosen', chosen);
    btn.classList.toggle('is-between', Boolean(end) && iso > start && iso < end);
    btn.setAttribute('aria-pressed', String(chosen));

    const label = [format(iso, { weekday: 'long', day: 'numeric', month: 'long' })];
    if (there.length) label.push(`booked: ${there.map(tripName).join(', ')}`);
    if (iso === start) label.push('arriving');
    if (iso === end) label.push('leaving');
    btn.setAttribute('aria-label', label.join(', '));
    btn.addEventListener('click', () => pickDay(iso));
    return btn;
}

function renderGrid(today) {
    const grid = el('picker-grid');
    const [y, m] = month.split('-').map(Number);
    const blanks = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Monday first
    const days = new Date(y, m, 0).getDate();

    const cells = WEEKDAYS.map(name => {
        const head = document.createElement('div');
        head.className = 'picker-weekday';
        head.setAttribute('aria-hidden', 'true');
        head.textContent = name;
        return head;
    });
    for (let i = 0; i < blanks; i++) cells.push(document.createElement('div'));
    for (let d = 1; d <= days; d++) cells.push(dayButton(`${month}-${pad(d)}`, today));
    grid.replaceChildren(...cells);
}

function renderVisitors(today) {
    const list = el('picker-visitors');
    const monthName = format(`${month}-01`, { month: 'long' });
    if (!bookings) {
        list.textContent = 'Checking who is there…';
        return;
    }
    const from = `${month}-01` < today ? today : `${month}-01`;
    const trips = overlapping(from, `${month}-31`);
    if (!trips.length) {
        list.textContent = `Nobody is booked in ${monthName} yet.`;
        return;
    }
    const title = document.createElement('strong');
    title.textContent = `Who's there in ${monthName}`;
    const ul = document.createElement('ul');
    trips.forEach(b => {
        const li = document.createElement('li');
        const name = document.createElement('span');
        name.className = 'fw-bold';
        name.textContent = tripName(b);
        li.append(name, ` ${formatStay(b.startDate, b.endDate)}`);
        ul.append(li);
    });
    list.replaceChildren(title, ul);
}

function summaryText() {
    if (!start) return 'Tap the day you arrive.';
    if (!end) return `Arriving ${formatDay(start)}. Now tap the day you leave.`;
    const nights = nightsBetween(start, end);
    const bits = [`${formatStay(start, end)}, ${nights} night${nights === 1 ? '' : 's'}.`];
    const there = overlapping(start, end);
    const others = [...new Set(there.filter(b => !isMine(b, myEmail)).map(tripName))];
    if (there.some(b => isMine(b, myEmail))) bits.push('You already have a stay booked then.');
    if (others.length) bits.push(`Also there: ${others.join(', ')}.`);
    return bits.join(' ');
}

function render() {
    if (!el('picker-grid')) return;
    const today = todayLocalIso();
    if (!month) month = today.slice(0, 7);
    el('picker-month').textContent = format(`${month}-01`, { month: 'long', year: 'numeric' });
    el('picker-prev').disabled = month <= today.slice(0, 7);
    renderGrid(today);
    renderVisitors(today);
    el('picker-summary').textContent = summaryText();
    el('picker-book').disabled = !(start && end);
}

el('picker-prev')?.addEventListener('click', () => shiftMonth(-1));
el('picker-next')?.addEventListener('click', () => shiftMonth(1));
el('picker-book')?.addEventListener('click', () => {
    openBookingForm({ title: familyName(myEmail), startDate: start, endDate: end });
});
window.addEventListener('chalet:booked', () => {
    start = '';
    end = '';
    render();
});

export function initBooking(user) {
    myEmail = user.email;
    bookings = null;
    month = start = end = '';
    render();
}

export function setBookings(list) {
    bookings = list;
    render();
}
