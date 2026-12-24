import { doc, collection, addDoc, query, onSnapshot, setDoc, serverTimestamp, orderBy, limit, where, getDocs, deleteDoc } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { db, ADMIN_EMAILS, familyName } from './config.js';
import { notifyHandover } from './notify.js';
import { SUPPLY_ITEMS, HOUSE_CHECKS, SUPPLY_KEYS, CHECK_KEYS, supplyLabel, checkLabel } from './houseChecklist.js';
import { today, numberWord, sentenceList, escapeHtml } from './dates.js';
import { offerFor, offerHtml, withoutOffers, myOffers } from './bringing.js';

let unsubscribe = null;
let unsubscribeReports = null;
let canEdit = false;
let currentUserEmail = '';
let house = null; // house/status, null until known

const field = (id) => document.getElementById(id);
const statusDoc = () => doc(db, 'house', 'status');
const missingKeys = (data) => SUPPLY_KEYS.filter(k => data?.supplies?.[k] !== true);
const openKeys = (data) => CHECK_KEYS.filter(k => data?.checks?.[k] !== true);

export async function initStock(currentUser) {
    if (!currentUser) return;
    currentUserEmail = currentUser.email;
    house = null;

    if (unsubscribe) unsubscribe();
    unsubscribe = onSnapshot(statusDoc(), (snap) => {
        house = snap.exists() ? snap.data() : {};
        render();
    });
    loadHandoverReports();
    await refreshStockAccess();
}

/** Who may edit depends on today's bookings, so check again each time the page opens. */
export async function refreshStockAccess() {
    const email = currentUserEmail;
    if (!email) return;
    try {
        const allowed = await isStaying(email);
        if (email !== currentUserEmail) return;
        canEdit = allowed;
    } catch (err) {
        console.warn('Could not check who may edit:', err.message);
    }
    render();
}

async function isStaying(email) {
    if (ADMIN_EMAILS.includes(email)) return true;
    const snapshot = await getDocs(query(collection(db, 'bookings'), where('userEmail', '==', email)));
    const now = today();
    return snapshot.docs.some(d => now >= d.data().startDate && now <= d.data().endDate);
}

async function save(changes) {
    if (!canEdit) return;
    try {
        await setDoc(statusDoc(), changes, { merge: true });
    } catch (err) {
        console.error('Saving the checklist failed:', err);
        Swal.fire({ title: 'That didn’t save', text: 'Please check your connection and try again.', icon: 'error' });
    }
}

// --- THE CHECKLIST ---
function rowHtml({ kind, key, label, on, yes, no, extra = '' }) {
    return `
        <div class="check-row ${kind}${on ? '' : ' is-off'}">
            <button type="button" role="checkbox" aria-checked="${on}" data-kind="${kind}" data-key="${key}" ${canEdit ? '' : 'disabled'}>
                <i class="bi bi-check-lg" aria-hidden="true"></i><span><b>${escapeHtml(label)}</b><em>${on ? yes : no}</em></span>
            </button>${extra}
        </div>`;
}

function render() {
    if (!house) return;
    field('readOnlyBanner').classList.toggle('d-none', canEdit);
    document.querySelector('.stock-hint').classList.toggle('d-none', !canEdit);

    const focused = document.activeElement?.dataset?.key;
    const groups = new Map();
    SUPPLY_ITEMS.forEach(item => {
        const group = item.group || 'Supplies';
        groups.set(group, [...(groups.get(group) || []), item]);
    });
    field('essentials-grid').innerHTML = [...groups].map(([name, items]) => `
        <section class="group"><h3>${escapeHtml(name)}</h3>${items.map(({ key, label }) => {
            const on = house.supplies?.[key] === true;
            return rowHtml({ kind: 'supply', key, label, on, yes: 'In stock', no: 'Running out', extra: on ? '' : offerHtml(house, key, label) });
        }).join('')}</section>`).join('');

    field('checks-grid').innerHTML = HOUSE_CHECKS.map(({ key, label }) =>
        rowHtml({ kind: 'check', key, label, on: house.checks?.[key] === true, yes: 'Done', no: 'To do' })
    ).join('') + rowHtml({ kind: 'laundry', key: 'laundry', label: 'No dirty laundry left', on: !house.laundry, yes: 'Done', no: 'Some left' });

    field('pantry-grid').innerHTML =
        rowHtml({ kind: 'pantry', key: 'tea', label: 'Tea or coffee', on: Boolean(house.tea), yes: 'There is some', no: 'None left' })
        + rowHtml({ kind: 'pantry', key: 'meal', label: 'One easy meal', on: Boolean(house.meal), yes: 'There is one', no: 'None left' });

    if (focused) document.querySelector(`#stock-section [data-key="${focused}"]`)?.focus();

    field('laundryLocationBox').classList.toggle('d-none', !house.laundry);
    [['laundryLocation', 'laundryLoc'], ['pantryDetails', 'foodDetails'], ['nextGuestNote', 'nextGuestNote']].forEach(([id, key]) => {
        const input = field(id);
        input.disabled = !canEdit;
        // Don't overwrite what someone is typing.
        if (document.activeElement !== input) input.value = house[key] || '';
    });

    const missing = missingKeys(house);
    const stocked = SUPPLY_KEYS.length - missing.length;
    field('stock-count').textContent = `${stocked} of ${SUPPLY_KEYS.length} in stock`;
    field('stock-level').style.width = `${stocked / SUPPLY_KEYS.length * 100}%`;

    const toBring = missing.filter(k => !offerFor(house, k));
    const offered = missing.length - toBring.length;
    field('stock-summary').textContent = toBring.length ? sentenceList(toBring.map(supplyLabel)) : 'Nothing at all';
    const todo = openKeys(house).length + (house.laundry ? 1 : 0);
    field('stock-todo').textContent = [
        offered ? `${numberWord(offered)} more ${offered === 1 ? 'is' : 'are'} already on the way.` : '',
        todo ? `${numberWord(todo)} last check${todo === 1 ? '' : 's'} still to do.` : 'All last checks done.'
    ].filter(Boolean).join(' ');
    field('btn-publish-report').disabled = !canEdit;
    field('btn-publish-report').classList.toggle('d-none', !canEdit);
}

document.getElementById('stock-section')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-kind]');
    if (!row || !house) return;
    const { kind, key } = row.dataset;
    const on = row.getAttribute('aria-checked') !== 'true';

    if (kind === 'supply') save({ supplies: { [key]: on }, ...(on ? withoutOffers([key]) : {}) });
    if (kind === 'check') save({ checks: { [key]: on } });
    if (kind === 'pantry') save({ [key]: on });
    if (kind === 'laundry') save({ laundry: !on });
});

[['laundryLocation', 'laundryLoc'], ['pantryDetails', 'foodDetails'], ['nextGuestNote', 'nextGuestNote']].forEach(([id, key]) => {
    document.getElementById(id)?.addEventListener('change', (e) => save({ [key]: e.target.value }));
});

// --- SIGN OFF ---
document.getElementById('btn-publish-report')?.addEventListener('click', async () => {
    if (!canEdit || !house) return;
    const missing = missingKeys(house);
    const open = openKeys(house);
    const left = [...open.map(checkLabel), ...(house.laundry ? ['Dirty laundry left'] : [])];

    const confirm = await Swal.fire({
        title: 'Ready to sign off?',
        html: `
            <p>${missing.length ? `Running out: ${escapeHtml(sentenceList(missing.map(supplyLabel)).toLowerCase())}.` : 'Everything is in stock.'}</p>
            ${left.length ? `<p>Not ticked: ${escapeHtml(left.join(', '))}.</p>` : ''}
            <p>The family gets an email with your note and what to bring.</p>`,
        showCancelButton: true,
        confirmButtonText: 'Sign off',
        cancelButtonText: 'Not yet'
    });
    if (!confirm.isConfirmed) return;

    const { bringing, ...state } = house;
    const note = field('nextGuestNote').value;
    try {
        await addDoc(collection(db, 'handover_reports'), {
            laundry: false, tea: false, meal: false, supplies: {}, checks: {},
            ...state,
            laundryLoc: field('laundryLocation').value,
            foodDetails: field('pantryDetails').value,
            nextGuestNote: note,
            userEmail: currentUserEmail,
            timestamp: serverTimestamp()
        });
    } catch (error) {
        Swal.fire({ title: 'Sign-off didn’t save', text: error.message, icon: 'error' });
        return;
    }

    // Anything I offered to bring and didn't is free for someone else to take.
    const mine = myOffers({ bringing }, currentUserEmail);
    if (mine.length) await save(withoutOffers(mine));

    try {
        await notifyHandover({
            userEmail: currentUserEmail,
            nextGuestNote: note,
            shoppingList: missing.map(supplyLabel),
            openChecks: open.map(checkLabel),
            laundryLeft: Boolean(house.laundry)
        });
        Swal.fire({ title: 'Signed off. Thank you!', text: 'Have a safe journey home.', icon: 'success', timer: 2600, showConfirmButton: false });
    } catch {
        Swal.fire({ title: 'Signed off', text: 'It’s saved, but the email to the family could not be sent.', icon: 'warning' });
    }
});

// --- EARLIER SIGN-OFFS ---
function loadHandoverReports() {
    if (unsubscribeReports) unsubscribeReports();

    const q = query(collection(db, 'handover_reports'), orderBy('timestamp', 'desc'), limit(20));
    unsubscribeReports = onSnapshot(q, (snapshot) => {
        const admin = ADMIN_EMAILS.includes(currentUserEmail);
        field('handover-list').innerHTML = snapshot.docs.map(d => reportHtml(d.id, d.data(), admin)).join('')
            || '<p class="muted">Nobody has signed off yet.</p>';
    });
}

function reportHtml(id, r, admin) {
    const when = (r.timestamp ? r.timestamp.toDate() : new Date()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const missing = missingKeys(r).map(supplyLabel);
    const open = openKeys(r).map(checkLabel);
    const lines = [
        ['Running out', missing.length ? sentenceList(missing) : 'Nothing, all in stock'],
        ['Not ticked', open.length ? open.join(', ') : 'Nothing, all checks done'],
        ['Laundry', r.laundry ? `Some left. ${r.laundryLoc || ''}` : 'None left'],
        ['Tea or coffee', r.tea ? 'Yes' : 'No'],
        ['One easy meal', r.meal ? 'Yes' : 'No'],
        ['Food', r.foodDetails],
        ['Note', r.nextGuestNote]
    ].filter(([, value]) => value);

    return `
        <details>
            <summary><b>${escapeHtml(familyName(r.userEmail))}</b><span>${when}</span><i class="bi bi-chevron-down" aria-hidden="true"></i></summary>
            <dl>${lines.map(([name, value]) => `<dt>${name}</dt><dd>${escapeHtml(value)}</dd>`).join('')}</dl>
            ${admin ? `<button type="button" class="btn btn-line btn-small" data-delete-report="${escapeHtml(id)}">Delete</button>` : ''}
        </details>`;
}

document.getElementById('handover-list')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-delete-report]');
    if (!btn) return;
    const result = await Swal.fire({
        title: 'Delete this sign-off?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Delete'
    });
    if (result.isConfirmed) await deleteDoc(doc(db, 'handover_reports', btn.dataset.deleteReport));
});

export function cleanupStock() {
    if (unsubscribe) unsubscribe();
    if (unsubscribeReports) unsubscribeReports();
    currentUserEmail = '';
    canEdit = false;
    house = null;
}
