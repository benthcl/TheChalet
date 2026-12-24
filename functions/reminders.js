// Decides who gets which reminder. No Firebase here, so it can be tested alone.
// All dates are YYYY-MM-DD in French time.
import { canonicalFamilyEmail, isExcludedEmail, familyName, SITE_URL } from './shared/family.js';
import { SUPPLY_KEYS, supplyLabel } from './shared/houseChecklist.js';
import { renderArrivalReminderEmail, renderLeavingReminderEmail } from './shared/emailTemplate.js';

export function parisDay(date) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(date);
    const get = (type) => parts.find(p => p.type === type).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDays(iso, days) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function hasSignedOff(booking, handovers) {
    const booker = canonicalFamilyEmail(booking.userEmail);
    return handovers.some(h =>
        canonicalFamilyEmail(h.userEmail) === booker
        && h.day >= booking.startDate && h.day <= booking.endDate);
}

/** Someone else offered to bring it ("I'll bring some" on the site) and gets there no later than this booker. */
function isOnItsWay(offer, booking, today) {
    return Boolean(offer?.email && offer.arrives)
        && offer.until >= today
        && offer.arrives <= booking.startDate
        && canonicalFamilyEmail(offer.email) !== canonicalFamilyEmail(booking.userEmail);
}

/**
 * @param {object} o
 * @param {Array} o.bookings   booking data plus its id
 * @param {object|null} o.status   house/status, or null if there is none
 * @param {Array} o.handovers  newest first, each with `day`
 * @returns {Array<{id:string,type:'arrive'|'leave',to:string,mail:{subject:string,text:string,html:string}}>}
 */
export function planReminders({ bookings, status, handovers, today }) {
    const tomorrow = addDays(today, 1);
    const inTwoDays = addDays(today, 2);
    const missingKeys = status ? SUPPLY_KEYS.filter(k => status.supplies?.[k] !== true) : [];
    const latest = handovers[0];
    const lastNote = latest?.nextGuestNote
        ? { who: familyName(latest.userEmail), text: latest.nextGuestNote }
        : null;

    const reminders = [];
    for (const b of bookings) {
        if (!b.startDate || !b.endDate || isExcludedEmail(b.userEmail)) continue;
        const who = familyName(b.userEmail);
        const missing = missingKeys.filter(k => !isOnItsWay(status.bringing?.[k], b, today)).map(supplyLabel);

        // The ID holds the date, so each reminder goes out once unless the trip moves.
        if (missing.length && (b.startDate === tomorrow || b.startDate === inTwoDays)) {
            reminders.push({
                id: `reminder-arrive-${b.id}-${b.startDate}`,
                type: 'arrive',
                to: b.userEmail,
                mail: renderArrivalReminderEmail({ ...b, who, missing, lastNote, siteUrl: SITE_URL })
            });
        }

        if (b.endDate === tomorrow && b.startDate <= today && !hasSignedOff(b, handovers)) {
            reminders.push({
                id: `reminder-leave-${b.id}-${b.endDate}`,
                type: 'leave',
                to: b.userEmail,
                mail: renderLeavingReminderEmail({ who, siteUrl: SITE_URL })
            });
        }
    }
    return reminders;
}
