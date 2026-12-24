// "I'll bring some": who has offered to bring a missing supply.
// Kept in house/status as bringing.<supply> = { email, arrives, until }.
import { doc, setDoc, deleteField } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { db, auth, familyName, canonicalFamilyEmail } from './config.js';
import { today, shiftDays, format, escapeHtml } from './dates.js';

const DAYS_WITHOUT_TRIP = 14;
let myTrip = null;

const samePerson = (a, b) => canonicalFamilyEmail(a) === canonicalFamilyEmail(b);

/** Home tells us about the signed-in person's current or next trip. */
export function rememberTrip(trip) {
    myTrip = trip;
}

/** Who is bringing it, or null. An offer lapses when that person's trip is over. */
export function offerFor(status, key) {
    const offer = status?.bringing?.[key];
    return offer?.email && offer.until >= today() ? offer : null;
}

/** Button to offer or take back, or a line saying who is on it. */
export function offerHtml(status, key, label) {
    const offer = offerFor(status, key);
    if (offer && !samePerson(offer.email, auth.currentUser?.email)) {
        const when = offer.arrives > today() ? `, arriving ${format(offer.arrives, { day: 'numeric', month: 'short' })}` : '';
        return `<span class="bring-who">${escapeHtml(familyName(offer.email))} is bringing some${escapeHtml(when)}</span>`;
    }
    return `
        <button type="button" class="bring-btn" data-bring="${escapeHtml(key)}" aria-pressed="${Boolean(offer)}" aria-label="${offer ? 'You’re bringing' : 'I’ll bring'} ${escapeHtml(label.toLowerCase())}">
            ${offer ? '<i class="bi bi-check-lg" aria-hidden="true"></i>You’re bringing it' : 'I’ll bring some'}
        </button>`;
}

/** Changes to save when an item is back in stock or its offer is withdrawn. */
export function withoutOffers(keys) {
    return { bringing: Object.fromEntries(keys.map(key => [key, deleteField()])) };
}

/** My own offers, so signing off can clear the ones I didn't bring. */
export function myOffers(status, email) {
    return Object.keys(status?.bringing || {}).filter(key => samePerson(status.bringing[key]?.email, email));
}

document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-bring]');
    const email = auth.currentUser?.email;
    if (!btn || !email) return;

    const key = btn.dataset.bring;
    const offer = {
        email,
        arrives: myTrip?.startDate || '',
        until: myTrip?.endDate || shiftDays(today(), DAYS_WITHOUT_TRIP)
    };
    btn.disabled = true;
    try {
        await setDoc(
            doc(db, 'house', 'status'),
            btn.getAttribute('aria-pressed') === 'true' ? withoutOffers([key]) : { bringing: { [key]: offer } },
            { merge: true }
        );
    } catch (err) {
        console.error('Saving the offer failed:', err);
        Swal.fire({
            title: 'That didn’t save',
            text: 'Please check your connection and try again. If it keeps happening, tell Ben.',
            icon: 'error',
            confirmButtonText: 'OK'
        });
    } finally {
        btn.disabled = false;
    }
});
