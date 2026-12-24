import { collection, addDoc, query, onSnapshot, serverTimestamp, doc, deleteDoc, updateDoc } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { db, auth, ADMIN_EMAILS, familyName, canonicalFamilyEmail } from './config.js';
import { notifyBooking } from './notify.js';
import { toDate, toIso, today, format, longRange, shortRange, nightsText, escapeHtml } from './dates.js';

const SAVE_LABEL = 'Save changes';
const BOOK_LABEL = 'Book these dates';
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

let unsubscribe = null;
let user = null;
let bookings = [];
let loaded = false;
let year, month; // month shown, 0–11
let picked = today();

/** My stays are navy; everyone else gets a colour from their trip's title, so it never changes. */
const MINE = '#1c4587';
const COLOURS = ['#1f6b4a', '#7a4a2b', '#5b5286', '#0f6e84', '#8a3b4c', '#5c6420'];

function isMine(booking) {
    return canonicalFamilyEmail(booking.userEmail) === canonicalFamilyEmail(user?.email);
}

function colourOf(booking) {
    if (isMine(booking)) return MINE;
    let hash = 0;
    for (const ch of String(booking.title || '')) {
        hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    }
    return COLOURS[hash % COLOURS.length];
}

function staysOn(iso) {
    return bookings.filter(b => b.startDate <= iso && b.endDate >= iso);
}

function setBookingFormMode(mode, data = null, bookingId = '') {
    const form = document.getElementById('booking-form');
    if (!form) return;

    const editing = mode === 'edit' && data;
    if (!editing) form.reset();
    document.getElementById('tripModalTitle').textContent = editing ? 'Change your trip' : 'Book your dates';
    document.getElementById('tripSubmitBtn').textContent = editing ? SAVE_LABEL : BOOK_LABEL;
    document.getElementById('tripEditId').value = editing ? bookingId : '';
    if (!editing) return;
    document.getElementById('tripTitle').value = data.title || '';
    document.getElementById('tripStart').value = data.startDate || '';
    document.getElementById('tripEnd').value = data.endDate || '';
    document.getElementById('tripArrival').value = data.arrivalTime || '';
    document.getElementById('tripDeparture').value = data.departureTime || '';
}

function showBookingForm() {
    bootstrap.Modal.getOrCreateInstance(document.getElementById('addTripModal')).show();
}

/** Open the booking pop-up to change an existing trip. */
export function openTripEditor(booking) {
    setBookingFormMode('edit', booking, booking.id);
    showBookingForm();
}

function openNewBooking(startIso = '') {
    setBookingFormMode('create');
    document.getElementById('tripStart').value = startIso;
    showBookingForm();
}

export function initCalendar(currentUser) {
    user = currentUser;
    loaded = false;
    showToday();

    if (unsubscribe) unsubscribe();
    unsubscribe = onSnapshot(query(collection(db, 'bookings')), (snapshot) => {
        bookings = snapshot.docs
            .map(d => ({ ...d.data(), id: d.id }))
            .filter(b => b.startDate && b.endDate)
            .sort((a, b) => a.startDate.localeCompare(b.startDate));
        loaded = true;
        render();
    });
}

export function cleanupCalendar() {
    if (unsubscribe) unsubscribe();
    unsubscribe = null;
    bookings = [];
    user = null;
}

/** The page may have been left open overnight, so draw it again when it opens. */
export function refreshCalendar() {
    if (user) render();
}

function showToday() {
    picked = today();
    year = toDate(picked).getFullYear();
    month = toDate(picked).getMonth();
    render();
}

function turnMonth(step) {
    const first = new Date(year, month + step, 1);
    year = first.getFullYear();
    month = first.getMonth();
    picked = today().startsWith(toIso(first).slice(0, 7)) ? today() : toIso(first);
    render();
}

function render() {
    renderMonth();
    renderPicked();
    renderStays();
}

function renderMonth() {
    const now = today();
    const first = new Date(year, month, 1);
    const length = new Date(year, month + 1, 0).getDate();
    const isoOf = (day) => toIso(new Date(year, month, day));

    document.getElementById('month-title').textContent = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    document.getElementById('month-today').classList.toggle('d-none', now.startsWith(isoOf(1).slice(0, 7)));

    let html = `<div class="week week-names" aria-hidden="true">${DAY_NAMES.map(n => `<span>${n}</span>`).join('')}</div>`;
    // Weeks start on Monday, so the first row can begin before the 1st.
    for (let start = 1 - (first.getDay() + 6) % 7; start <= length; start += 7) {
        const days = [0, 1, 2, 3, 4, 5, 6].filter(i => start + i >= 1 && start + i <= length);
        const lanes = []; // last column used in each row of bars
        let bars = '';

        for (const b of bookings) {
            const cols = days.filter(i => b.startDate <= isoOf(start + i) && b.endDate >= isoOf(start + i));
            if (!cols.length) continue;
            const from = cols[0];
            const to = cols[cols.length - 1];
            let lane = lanes.findIndex(end => end < from);
            if (lane < 0) lane = lanes.length;
            lanes[lane] = to;
            const ends = `${isoOf(start + from) === b.startDate ? ' starts' : ''}${isoOf(start + to) === b.endDate ? ' ends' : ''}${from === to ? ' single' : ''}`;
            bars += `<span class="stay${ends}" style="grid-column:${from + 1}/span ${cols.length};grid-row:${lane + 2};background:${colourOf(b)}">${escapeHtml(from === to ? familyName(b.userEmail) : b.title)}</span>`;
        }

        const cells = days.map(i => {
            const iso = isoOf(start + i);
            const names = staysOn(iso).map(b => b.title).join(', ');
            const label = `${format(iso, { weekday: 'long', day: 'numeric', month: 'long' })}, ${names || 'empty'}`;
            return `<button type="button" class="day${iso < now ? ' past' : ''}${iso === now ? ' today' : ''}" style="grid-column:${i + 1};grid-row:1/span ${lanes.length + 2}" data-day="${iso}" aria-pressed="${iso === picked}" aria-label="${escapeHtml(label)}"><b>${start + i}</b></button>`;
        }).join('');
        html += `<div class="week">${cells}${bars}</div>`;
    }
    document.getElementById('month-grid').innerHTML = html;
}

/** Strip under the month: who is there on the day you tapped, and a button to book from it. */
function renderPicked() {
    const stays = staysOn(picked);
    const past = picked < today();
    const list = stays.map(b => `
        <button type="button" class="picked-stay" data-trip="${escapeHtml(b.id)}">
            <i style="background:${colourOf(b)}"></i>
            <span><b>${escapeHtml(b.title)}</b>${escapeHtml(shortRange(b.startDate, b.endDate))}</span>
            <i class="bi bi-chevron-right" aria-hidden="true"></i>
        </button>`).join('');

    document.getElementById('picked-day').innerHTML = `
        <div class="picked-head">
            <p><strong>${format(picked, { weekday: 'long', day: 'numeric', month: 'long' })}</strong>${!loaded ? '…' : stays.length ? 'Staying at the chalet' : past ? 'The house was empty' : 'The house is empty'}</p>
            ${past ? '' : `<button type="button" class="btn btn-main btn-small" data-book="${picked}" aria-label="Book from this day">Book</button>`}
        </div>
        ${list}`;
}

function houseNow(now) {
    const here = staysOn(now);
    if (here.length) {
        const names = here.map(b => b.title);
        const last = here.map(b => b.endDate).sort().pop();
        const until = last === now ? 'today' : format(last, { weekday: 'long', day: 'numeric', month: 'long' });
        return `At the chalet until ${until}: ${names.join(', ')}.`;
    }
    const next = bookings.find(b => b.startDate > now);
    return next
        ? `The house is empty until ${format(next.startDate, { weekday: 'long', day: 'numeric', month: 'long' })}.`
        : 'The house is empty, and nobody has booked yet.';
}

function renderStays() {
    if (!loaded) return;
    const now = today();
    const ahead = bookings.filter(b => b.endDate >= now);
    const mine = ahead.find(isMine);
    const others = ahead.filter(b => b !== mine);

    document.getElementById('calendar-now').textContent = houseNow(now);

    const card = document.getElementById('next-stay');
    card.classList.toggle('d-none', !mine);
    card.innerHTML = mine ? `
        <span>${mine.startDate <= now ? 'Your stay' : 'Your next stay'}</span>
        <h2>${escapeHtml(shortRange(mine.startDate, mine.endDate, 'long'))}</h2>
        <p>${escapeHtml(mine.title)}. ${nightsText(mine.startDate, mine.endDate)}.</p>
        <button type="button" class="btn btn-light-solid" data-trip="${escapeHtml(mine.id)}">See or change my trip</button>` : '';

    document.getElementById('coming-title').textContent = mine ? 'Also coming up' : 'Coming up';
    document.getElementById('coming-up').innerHTML = others.map(b => `
        <li><button type="button" data-trip="${escapeHtml(b.id)}">
            <i style="background:${colourOf(b)}"></i>
            <span><b>${escapeHtml(b.title)}</b>${b.startDate <= now ? 'There now' : nightsText(b.startDate, b.endDate)}</span>
            <strong>${escapeHtml(shortRange(b.startDate, b.endDate))}</strong>
        </button></li>`).join('') || '<li class="muted">No other stays booked yet.</li>';
}

function openTrip(id) {
    const trip = bookings.find(b => b.id === id);
    if (!trip || !user) return;
    const modalEl = document.getElementById('viewTripModal');
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);

    const times = [
        trip.arrivalTime && `Arriving around ${trip.arrivalTime}`,
        trip.departureTime && `Leaving around ${trip.departureTime}`
    ].filter(Boolean);
    document.getElementById('viewTripContent').innerHTML = `
        <h3>${escapeHtml(trip.title)}</h3>
        <p class="trip-dates">${escapeHtml(longRange(trip.startDate, trip.endDate))}</p>
        ${times.map(t => `<p>${escapeHtml(t)}</p>`).join('')}
        <p class="muted">Booked by ${escapeHtml(familyName(trip.userEmail))}</p>`;

    const canEdit = trip.userEmail === user.email || ADMIN_EMAILS.includes(user.email);
    document.getElementById('tripControls').classList.toggle('d-none', !canEdit);

    document.getElementById('editTripBtn').onclick = () => {
        modalEl.addEventListener('hidden.bs.modal', () => openTripEditor(trip), { once: true });
        modal.hide();
    };
    document.getElementById('deleteTripBtn').onclick = async () => {
        const result = await Swal.fire({
            title: 'Cancel this trip?',
            text: 'This can’t be undone.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Yes, cancel it',
            cancelButtonText: 'Keep it'
        });
        if (!result.isConfirmed) return;
        try {
            await deleteDoc(doc(db, 'bookings', trip.id));
            modal.hide();
        } catch (error) {
            Swal.fire({ title: 'The trip wasn’t cancelled', text: error.message, icon: 'error' });
        }
    };
    modal.show();
}

document.getElementById('month-prev')?.addEventListener('click', () => turnMonth(-1));
document.getElementById('month-next')?.addEventListener('click', () => turnMonth(1));
document.getElementById('month-today')?.addEventListener('click', showToday);
document.getElementById('btn-new-trip')?.addEventListener('click', () => openNewBooking());
document.getElementById('addTripModal')?.addEventListener('hidden.bs.modal', () => setBookingFormMode('create'));
document.getElementById('calendar-section')?.addEventListener('click', (e) => {
    const day = e.target.closest('[data-day]');
    const book = e.target.closest('[data-book]');
    const trip = e.target.closest('[data-trip]');
    if (day) {
        picked = day.dataset.day;
        document.querySelectorAll('[data-day]').forEach(d => d.setAttribute('aria-pressed', d === day));
        renderPicked();
    } else if (book) {
        openNewBooking(book.dataset.book);
    } else if (trip) {
        openTrip(trip.dataset.trip);
    }
});

const bookingForm = document.getElementById('booking-form');
if (bookingForm) {
    bookingForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!auth.currentUser) return;

        const editId = document.getElementById('tripEditId').value.trim();
        const title = document.getElementById('tripTitle').value.trim();
        const start = document.getElementById('tripStart').value;
        const end = document.getElementById('tripEnd').value;
        const arrive = document.getElementById('tripArrival').value.trim();
        const depart = document.getElementById('tripDeparture').value.trim();

        if (end < start) {
            return Swal.fire({
                title: 'Please check the dates',
                text: 'You can’t leave before you arrive.',
                icon: 'warning'
            });
        }

        const submitBtn = document.getElementById('tripSubmitBtn');
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = editId ? 'Saving…' : 'Booking…';
        }

        try {
            const payload = {
                title,
                startDate: start,
                endDate: end,
                arrivalTime: arrive,
                departureTime: depart
            };

            if (editId) {
                await updateDoc(doc(db, 'bookings', editId), {
                    ...payload,
                    updatedAt: serverTimestamp()
                });
                bootstrap.Modal.getInstance(document.getElementById('addTripModal'))?.hide();
                setBookingFormMode('create');
                try {
                    await notifyBooking({
                        action: 'updated',
                        ...payload,
                        bookerEmail: auth.currentUser.email
                    });
                    Swal.fire({
                        title: 'Updated!',
                        text: 'Your trip changes are saved.',
                        icon: 'success',
                        timer: 2000,
                        showConfirmButton: false
                    });
                } catch {
                    Swal.fire({
                        title: 'Updated',
                        text: 'Saved, but the family email could not be queued.',
                        icon: 'warning'
                    });
                }
            } else {
                await addDoc(collection(db, 'bookings'), {
                    ...payload,
                    userEmail: auth.currentUser.email,
                    timestamp: serverTimestamp()
                });
                bootstrap.Modal.getInstance(document.getElementById('addTripModal'))?.hide();
                setBookingFormMode('create');
                try {
                    await notifyBooking({
                        action: 'booked',
                        ...payload,
                        bookerEmail: auth.currentUser.email
                    });
                    Swal.fire({
                        title: 'Booked!',
                        text: 'Your trip has been added to the calendar.',
                        icon: 'success',
                        timer: 2000,
                        showConfirmButton: false
                    });
                } catch {
                    Swal.fire({
                        title: 'Booked',
                        text: 'Saved, but the family email could not be queued.',
                        icon: 'warning'
                    });
                }
            }
        } catch (error) {
            Swal.fire({
                title: editId ? 'Update failed' : 'Booking failed',
                text: error.message,
                icon: 'error'
            });
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = editId ? SAVE_LABEL : BOOK_LABEL;
            }
        }
    });
}
