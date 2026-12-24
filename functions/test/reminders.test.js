import test from 'node:test';
import assert from 'node:assert/strict';
import { planReminders, parisDay, addDays } from '../reminders.js';
import { SUPPLY_KEYS } from '../shared/houseChecklist.js';
import { FAMILY_EMAIL_LIST, EXCLUDED_EMAILS } from '../shared/family.js';

const me = FAMILY_EMAIL_LIST[1];
const today = '2027-01-06';
const full = { supplies: Object.fromEntries(SUPPLY_KEYS.map(k => [k, true])) };
const noMilk = { supplies: { ...full.supplies, milk: false } };
const trip = (startDate, endDate, extra = {}) => ({ id: 'b1', userEmail: me, title: 'T', startDate, endDate, ...extra });
const plan = (o) => planReminders({ bookings: [], status: full, handovers: [], today, ...o });
const ids = (o) => plan(o).map(r => r.id);

test('arrival: two days before, to the booker only, listing what is missing', () => {
    const [r, ...rest] = plan({ bookings: [trip('2027-01-08', '2027-01-10')], status: noMilk });
    assert.equal(rest.length, 0);
    assert.equal(r.to, me);
    assert.equal(r.mail.subject, 'Coming to the chalet Friday? 1 thing to bring');
    assert.match(r.mail.text, /please bring: Milk\./);
    assert.match(r.mail.html, /TheChalet\/#stock/);
});
test('arrival: nothing missing or no house status sends nothing', () => {
    const bookings = [trip('2027-01-08', '2027-01-10')];
    assert.deepEqual(ids({ bookings }), []);
    assert.deepEqual(ids({ bookings, status: null }), []);
});
test('arrival: skips what someone else brings in time, keeps my own offer and late ones', () => {
    const bookings = [trip('2027-01-08', '2027-01-10')];
    const withOffer = (email, arrives, until) => ({ ...noMilk, bringing: { milk: { email, arrives, until } } });
    const other = FAMILY_EMAIL_LIST[2];
    assert.deepEqual(ids({ bookings, status: withOffer(other, '2027-01-07', '2027-01-09') }), []);
    assert.equal(ids({ bookings, status: withOffer(other, '2027-01-09', '2027-01-12') }).length, 1);
    assert.equal(ids({ bookings, status: withOffer(other, '2027-01-02', '2027-01-05') }).length, 1);
    assert.equal(ids({ bookings, status: withOffer(other, '', '2027-01-20') }).length, 1);
    assert.equal(ids({ bookings, status: withOffer(me, '2027-01-08', '2027-01-10') }).length, 1);
});
test('arrival: late booking is caught the day before, others wait', () => {
    assert.equal(ids({ bookings: [trip('2027-01-07', '2027-01-10')], status: noMilk }).length, 1);
    assert.equal(ids({ bookings: [trip('2027-01-06', '2027-01-10')], status: noMilk }).length, 0);
    assert.equal(ids({ bookings: [trip('2027-01-09', '2027-01-10')], status: noMilk }).length, 0);
});
test('arrival: same ID on both days, new ID when the trip moves', () => {
    const bookings = [trip('2027-01-08', '2027-01-10')];
    const first = ids({ bookings, status: noMilk });
    assert.deepEqual(ids({ bookings, status: noMilk, today: '2027-01-07' }), first);
    assert.notDeepEqual(ids({ bookings: [trip('2027-01-07', '2027-01-10')], status: noMilk }), first);
});
test('leaving: evening before, even when fully stocked', () => {
    const [r] = plan({ bookings: [trip('2027-01-03', '2027-01-07')] });
    assert.equal(r.type, 'leave');
    assert.equal(r.to, me);
    assert.match(r.mail.html, /TheChalet\/#stock/);
});
test('leaving: skipped once signed off, but not for an older or other sign-off', () => {
    const bookings = [trip('2027-01-03', '2027-01-07')];
    assert.equal(ids({ bookings, handovers: [{ userEmail: me, day: '2027-01-06' }] }).length, 0);
    assert.equal(ids({ bookings, handovers: [{ userEmail: me, day: '2026-12-20' }] }).length, 1);
    assert.equal(ids({ bookings, handovers: [{ userEmail: FAMILY_EMAIL_LIST[2], day: '2027-01-06' }] }).length, 1);
});
test('leaving: a day trip gets none', () => {
    assert.deepEqual(ids({ bookings: [trip('2027-01-07', '2027-01-07')] }), []);
});
test('removed accounts and incomplete bookings are ignored', () => {
    assert.deepEqual(ids({
        bookings: [trip('2027-01-08', '2027-01-10', { userEmail: EXCLUDED_EMAILS[0] }), trip('', '')],
        status: noMilk
    }), []);
});
test('names and notes are escaped', () => {
    const [r] = plan({
        bookings: [trip('2027-01-08', '2027-01-10')], status: noMilk,
        handovers: [{ userEmail: me, day: '2026-12-20', nextGuestNote: '<img src=x>' }]
    });
    assert.ok(!r.mail.html.includes('<img src=x>'));
});
test('dates hold across clock changes, month ends and midnight', () => {
    assert.equal(addDays('2027-03-27', 2), '2027-03-29');
    assert.equal(addDays('2027-10-30', 2), '2027-11-01');
    assert.equal(parisDay(new Date('2027-01-05T23:30:00Z')), '2027-01-06');
    assert.equal(parisDay(new Date('2027-07-05T22:30:00Z')), '2027-07-06');
});
