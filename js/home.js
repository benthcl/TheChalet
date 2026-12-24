import { collection, query, orderBy, onSnapshot, doc, limit } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { db, ADMIN_EMAILS, FAMILY_EMAIL_LIST, LEADERBOARD_SCORING_LIVE, LEADERBOARD_SCORE_FROM, familyName, isKnownFamily, isExcludedEmail, canonicalFamilyEmail } from './config.js';
import {
    SUPPLY_KEYS, CHECK_KEYS, supplyLabel
} from './houseChecklist.js';
import { openTripEditor } from './calendar.js';
import { today as todayStr, shiftDays, daysBetween, longRange, format, numberWord, escapeHtml } from './dates.js';
import { rememberTrip, offerFor, offerHtml } from './bringing.js';

let currentUser = null;
let houseStatus = null; // null until known
let bookingsKnown = false;
let unsubTrip = null;
let unsubStatus = null;
let unsubIssues = null;
let unsubBoard = null;
let unsubHandovers = null;
let unsubLastHandover = null;

/** Cached players for profile clicks */
let leaderboardCache = {};

const POINTS = {
    missedHandover: -15,
    missingEssential: -2,
    failedCheck: -3,
    laundryLeft: -5,
    noTea: -1,
    noMeal: -1,
    perfectExit: 10,
    issue: 2,
    resolve: 8,
    vote: 1
};

const leaderboardState = {
    bookings: [],
    issues: [],
    handovers: []
};

function displayName(email) {
    return familyName(email);
}

function handoverDay(h) {
    if (h.timestamp && typeof h.timestamp.toDate === 'function') {
        return h.timestamp.toDate().toISOString().split('T')[0];
    }
    return null;
}

function issueDay(issue) {
    if (issue.timestamp && typeof issue.timestamp.toDate === 'function') {
        return issue.timestamp.toDate().toISOString().split('T')[0];
    }
    return null;
}

function resolvedDay(issue) {
    if (issue.resolvedAt && typeof issue.resolvedAt.toDate === 'function') {
        return issue.resolvedAt.toDate().toISOString().split('T')[0];
    }
    if (issue.resolvedClaimedAt && typeof issue.resolvedClaimedAt.toDate === 'function') {
        return issue.resolvedClaimedAt.toDate().toISOString().split('T')[0];
    }
    return issueDay(issue);
}

function findHandoverForBooking(booking, handovers) {
    const graceEnd = shiftDays(booking.endDate, 2);
    const bookerKey = canonicalFamilyEmail(booking.userEmail);
    const matches = handovers.filter(h => {
        if (canonicalFamilyEmail(h.userEmail) !== bookerKey) return false;
        const day = handoverDay(h);
        if (!day) return false;
        return day >= booking.startDate && day <= graceEnd;
    });
    if (!matches.length) return null;
    return matches.sort((a, b) => {
        const ta = a.timestamp?.toMillis?.() ?? 0;
        const tb = b.timestamp?.toMillis?.() ?? 0;
        return tb - ta;
    })[0];
}

function pushEvent(player, event) {
    player.events.push(event);
    player.score += event.points;
}

function ensurePlayer(map, email) {
    if (!email || isExcludedEmail(email) || !isKnownFamily(email)) return null;
    const key = canonicalFamilyEmail(email);
    if (!key) return null;
    if (!map[key]) {
        map[key] = {
            email: key,
            score: 0,
            missedHandovers: 0,
            perfectExits: 0,
            messyExits: 0,
            issues: 0,
            fixes: 0,
            votes: 0,
            events: []
        };
    }
    return map[key];
}

function buildLeaderboardMap() {
    const map = {};
    const today = todayStr();
    const scoreFrom = LEADERBOARD_SCORE_FROM || today;

    // Seed known family once each (canonical email) so the board isn't empty
    [...ADMIN_EMAILS, ...FAMILY_EMAIL_LIST].forEach(email => ensurePlayer(map, email));
    leaderboardState.bookings.forEach(b => ensurePlayer(map, b.userEmail));
    leaderboardState.handovers.forEach(h => ensurePlayer(map, h.userEmail));
    leaderboardState.issues.forEach(i => {
        ensurePlayer(map, i.userEmail);
        ensurePlayer(map, i.resolvedByEmail);
        (i.votedBy || []).forEach(e => ensurePlayer(map, e));
        (i.downvotedBy || []).forEach(e => ensurePlayer(map, e));
    });

    if (!LEADERBOARD_SCORING_LIVE) {
        Object.values(map).forEach(p => {
            p.score = 0;
            p.events = [];
            p.missedHandovers = 0;
            p.perfectExits = 0;
            p.messyExits = 0;
            p.issues = 0;
            p.fixes = 0;
            p.votes = 0;
        });
        return map;
    }

    // Past stays ending on/after SCORE_FROM
    leaderboardState.bookings.forEach(booking => {
        if (!booking.userEmail || !booking.endDate) return;
        if (booking.endDate >= today) return;
        if (booking.endDate < scoreFrom) return;

        const player = ensurePlayer(map, booking.userEmail);
        if (!player) return;

        const tripLabel = booking.title || 'Trip';
        const report = findHandoverForBooking(booking, leaderboardState.handovers);

        if (!report) {
            player.missedHandovers += 1;
            pushEvent(player, {
                points: POINTS.missedHandover,
                title: 'Left without signing off',
                detail: `${tripLabel} · ended ${booking.endDate}`,
                date: booking.endDate
            });
            return;
        }

        const supplies = report.supplies || {};
        const checks = report.checks || {};
        const missing = SUPPLY_KEYS.filter(k => supplies[k] !== true).length;
        const failed = CHECK_KEYS.filter(k => checks[k] !== true).length;
        const reportDay = handoverDay(report) || booking.endDate;

        // Signing off is expected → 0 event (shown for clarity)
        pushEvent(player, {
            points: 0,
            title: 'Signed off',
            detail: `${tripLabel} · ${reportDay}`,
            date: reportDay
        });

        if (missing > 0) {
            pushEvent(player, {
                points: missing * POINTS.missingEssential,
                title: `${missing} essential${missing > 1 ? 's' : ''} left empty`,
                detail: tripLabel,
                date: reportDay
            });
        }
        if (failed > 0) {
            pushEvent(player, {
                points: failed * POINTS.failedCheck,
                title: `${failed} leaving-check${failed > 1 ? 's' : ''} skipped`,
                detail: tripLabel,
                date: reportDay
            });
        }
        if (report.laundry) {
            pushEvent(player, {
                points: POINTS.laundryLeft,
                title: 'Dirty laundry left behind',
                detail: tripLabel,
                date: reportDay
            });
        }
        if (!report.tea) {
            pushEvent(player, {
                points: POINTS.noTea,
                title: 'No tea/coffee left',
                detail: tripLabel,
                date: reportDay
            });
        }
        if (!report.meal) {
            pushEvent(player, {
                points: POINTS.noMeal,
                title: 'No meal left for next guests',
                detail: tripLabel,
                date: reportDay
            });
        }

        const isPerfect = missing === 0 && failed === 0 && !report.laundry && report.tea && report.meal;
        if (isPerfect) {
            player.perfectExits += 1;
            pushEvent(player, {
                points: POINTS.perfectExit,
                title: 'Perfect exit',
                detail: `${tripLabel} — clean, stocked & checks done`,
                date: reportDay
            });
        } else if (missing > 0 || failed > 0 || report.laundry || !report.tea || !report.meal) {
            player.messyExits += 1;
        }
    });

    leaderboardState.issues.forEach(issue => {
        const day = issueDay(issue);
        if (!day || day >= scoreFrom) {
            if (issue.userEmail) {
                const author = ensurePlayer(map, issue.userEmail);
                if (author) {
                    author.issues += 1;
                    pushEvent(author, {
                        points: POINTS.issue,
                        title: 'Issue reported',
                        detail: issue.title || 'Community board',
                        date: day || ''
                    });
                }
            }

            const voters = new Set([
                ...(issue.votedBy || []),
                ...(issue.downvotedBy || [])
            ]);
            voters.forEach(voterEmail => {
                const voter = ensurePlayer(map, voterEmail);
                if (!voter) return;
                voter.votes += 1;
                const kind = (issue.votedBy || []).includes(voterEmail) ? 'Upvoted' : 'Downvoted';
                pushEvent(voter, {
                    points: POINTS.vote,
                    title: `${kind} an issue`,
                    detail: issue.title || 'Community board',
                    date: day || ''
                });
            });
        }

        // Points only after Ben confirms the fix
        if (issue.status === 'resolved' && issue.resolvedByEmail) {
            const rDay = resolvedDay(issue);
            if (rDay && rDay < scoreFrom) return;
            const fixer = ensurePlayer(map, issue.resolvedByEmail);
            if (fixer) {
                fixer.fixes += 1;
                pushEvent(fixer, {
                    points: POINTS.resolve,
                    title: 'Issue fixed',
                    detail: issue.title || 'Community board',
                    date: rDay || ''
                });
            }
        }
    });

    // Sort each player's events newest-ish first
    Object.values(map).forEach(p => {
        p.events.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    });

    return map;
}

function openLeaderboardProfile(email) {
    const player = leaderboardCache[email];
    if (!player) return;

    const name = displayName(email);
    const avatar = document.getElementById('profileAvatar');
    const nameEl = document.getElementById('profileName');
    const emailEl = document.getElementById('profileEmail');
    const scoreEl = document.getElementById('profileScore');
    const eventsEl = document.getElementById('profileEvents');

    if (avatar) avatar.textContent = name.charAt(0).toUpperCase();
    if (nameEl) nameEl.textContent = name;
    if (emailEl) emailEl.textContent = email;

    const displayScore = LEADERBOARD_SCORING_LIVE ? player.score : 0;
    if (scoreEl) {
        scoreEl.classList.toggle('is-negative', displayScore < 0);
        scoreEl.innerHTML = `${displayScore > 0 ? '+' : ''}${displayScore}<span>pts</span>`;
    }

    if (eventsEl) {
        if (!LEADERBOARD_SCORING_LIVE) {
            eventsEl.innerHTML = `
                <div class="text-secondary small py-2">
                    Scoring is paused — everyone is at <strong>0</strong> for now.
                    When scoring goes live, every gain and penalty will appear here.
                </div>`;
        } else if (!player.events.length) {
            eventsEl.innerHTML = `<div class="text-secondary small py-2">No point events yet.</div>`;
        } else {
            eventsEl.innerHTML = player.events.map(ev => {
                const ptsClass = ev.points < 0 ? 'is-negative' : ev.points === 0 ? 'is-zero' : '';
                const ptsLabel = ev.points > 0 ? `+${ev.points}` : `${ev.points}`;
                return `
                <div class="profile-event">
                    <div>
                        <div class="profile-event-title">${escapeHtml(ev.title)}</div>
                        <div class="profile-event-meta">${escapeHtml(ev.detail)}${ev.date ? ' · ' + escapeHtml(ev.date) : ''}</div>
                    </div>
                    <div class="profile-event-pts ${ptsClass}">${ptsLabel}</div>
                </div>`;
            }).join('');
        }
    }

    const modalEl = document.getElementById('leaderboardProfileModal');
    if (modalEl && window.bootstrap) new bootstrap.Modal(modalEl).show();
}

window.openLeaderboardProfile = openLeaderboardProfile;

function renderLeaderboard() {
    const el = document.getElementById('leaderboard-list');
    if (!el) return;

    const banner = document.getElementById('leaderboard-status-banner');
    if (banner) {
        if (!LEADERBOARD_SCORING_LIVE) {
            banner.classList.remove('d-none');
            banner.textContent = 'Scoring is paused. Everyone is at 0 — click a profile to open it. Turn scoring on in config when you’re ready.';
        } else {
            banner.classList.remove('d-none');
            banner.textContent = `Scoring live from ${LEADERBOARD_SCORE_FROM}. Click someone to see their full point history.`;
        }
    }

    const map = buildLeaderboardMap();
    leaderboardCache = map;

    const ranked = Object.values(map)
        .sort((a, b) => {
            const sa = LEADERBOARD_SCORING_LIVE ? a.score : 0;
            const sb = LEADERBOARD_SCORING_LIVE ? b.score : 0;
            if (sb !== sa) return sb - sa;
            return displayName(a.email).localeCompare(displayName(b.email));
        });

    if (!ranked.length) {
        el.innerHTML = `<div class="text-secondary small py-3">No family members found yet.</div>`;
        return;
    }

    el.innerHTML = ranked.map((p, i) => {
        const rank = i + 1;
        const name = displayName(p.email);
        const score = LEADERBOARD_SCORING_LIVE ? p.score : 0;
        const scoreClass = score < 0 ? 'is-negative' : '';
        const scoreLabel = score > 0 ? `+${score}` : `${score}`;

        let subtitle = 'Tap for details';
        if (LEADERBOARD_SCORING_LIVE) {
            const bits = [];
            if (p.perfectExits) bits.push(`${p.perfectExits} perfect`);
            if (p.messyExits) bits.push(`${p.messyExits} messy`);
            if (p.missedHandovers) bits.push(`${p.missedHandovers} missed`);
            if (p.issues) bits.push(`${p.issues} reports`);
            if (p.fixes) bits.push(`${p.fixes} fixes`);
            if (p.votes) bits.push(`${p.votes} votes`);
            if (bits.length) subtitle = bits.join(' · ');
        }

        return `
        <div class="leaderboard-row rank-${rank <= 3 ? rank : 'x'}" role="button" tabindex="0" data-email="${escapeHtml(p.email)}">
            <div class="leaderboard-rank">${rank}</div>
            <div class="leaderboard-avatar">${escapeHtml(name.charAt(0).toUpperCase())}</div>
            <div class="leaderboard-meta">
                <div class="leaderboard-name">${escapeHtml(name)}</div>
                <div class="leaderboard-breakdown">${escapeHtml(subtitle)}</div>
            </div>
            <div class="leaderboard-score ${scoreClass}">${scoreLabel}<span>pts</span></div>
        </div>`;
    }).join('');

    el.querySelectorAll('.leaderboard-row[data-email]').forEach(row => {
        const open = () => openLeaderboardProfile(row.dataset.email);
        row.addEventListener('click', open);
        row.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                open();
            }
        });
    });
}

function startLeaderboard() {
    if (unsubBoard) unsubBoard();
    if (unsubHandovers) unsubHandovers();

    unsubBoard = onSnapshot(collection(db, 'complaints'), (snap) => {
        leaderboardState.issues = snap.docs.map(d => d.data());
        renderLeaderboard();
    });

    unsubHandovers = onSnapshot(collection(db, 'handover_reports'), (snap) => {
        leaderboardState.handovers = snap.docs.map(d => d.data());
        renderLeaderboard();
        renderMyTrip();
    });
}


export function initHome(user) {
    currentUser = user;
    houseStatus = null;
    bookingsKnown = false;
    leaderboardState.bookings = [];
    leaderboardState.handovers = [];

    startTripListener();
    startStatusListener();
    startIssuesListener();
    startLastNoteListener();
    startLeaderboard();
}

/** The last guests' note, or else the food they left. Hidden if they left neither. */
function startLastNoteListener() {
    if (unsubLastHandover) unsubLastHandover();

    const q = query(collection(db, 'handover_reports'), orderBy('timestamp', 'desc'), limit(1));
    unsubLastHandover = onSnapshot(q, (snap) => {
        const last = snap.empty ? null : snap.docs[0].data();
        const note = (last?.nextGuestNote || '').trim();
        const food = (last?.foodDetails || '').trim();
        const text = note || (food && `There’s some food left: ${food}`);

        document.getElementById('home-notes').classList.toggle('d-none', !text);
        if (!text) return;
        const when = last.timestamp?.toDate?.().toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
        document.getElementById('last-handover-note').textContent = text;
        document.getElementById('last-handover-by').textContent = [familyName(last.userEmail), when].filter(Boolean).join(', ');
    });
}

function startTripListener() {
    if (unsubTrip) unsubTrip();

    unsubTrip = onSnapshot(collection(db, 'bookings'), (snap) => {
        const bookings = snap.docs
            .map(d => ({ ...d.data(), id: d.id }))
            .filter(b => b.startDate && b.endDate);
        leaderboardState.bookings = bookings;
        bookingsKnown = true;
        renderMyTrip();
        renderLeaderboard();
    });
}

function isMine(booking, email) {
    return canonicalFamilyEmail(booking.userEmail) === canonicalFamilyEmail(email);
}

/** My current stay, or else my next one. */
function findMyTrip(today) {
    return leaderboardState.bookings
        .filter(b => b.endDate >= today && isMine(b, currentUser.email))
        .sort((a, b) => a.startDate.localeCompare(b.startDate))[0] || null;
}

/** Top of Home: changes with where you are in your trip. */
function renderMyTrip() {
    if (!currentUser || !bookingsKnown) return;

    const today = todayStr();
    const trip = findMyTrip(today);
    const staying = Boolean(trip) && trip.startDate <= today;
    rememberTrip(trip);
    arrangeHome(staying);

    const main = (action, label) => `<button type="button" class="btn btn-light-solid" data-trip-action="${action}">${label}</button>`;
    const other = (action, label) => `<button type="button" class="btn btn-light-line" data-trip-action="${action}">${label}</button>`;

    let title, text, buttons;
    if (!trip) {
        title = 'Book your dates';
        text = 'See who’s there and choose your days.';
        buttons = main('calendar', 'Open the calendar');
    } else if (!staying) {
        const days = daysBetween(today, trip.startDate);
        title = days === 1 ? 'You’re going tomorrow' : `${numberWord(days)} days to go`;
        text = longRange(trip.startDate, trip.endDate);
        buttons = main('calendar', 'Open the calendar') + other('change', 'Change my trip');
    } else if (trip.endDate > today) {
        title = 'Enjoy your stay';
        text = `Until ${format(trip.endDate, { weekday: 'long', day: 'numeric', month: 'long' })}`;
        buttons = main('broken', 'Report a problem') + other('change', 'Change my trip');
    } else if (findHandoverForBooking(trip, leaderboardState.handovers)) {
        title = 'All signed off';
        text = 'Thank you, and have a safe journey home.';
        buttons = main('calendar', 'Plan another stay');
    } else {
        title = 'Leaving today?';
        text = 'Two minutes to tick off what’s left, so the next family knows what to bring.';
        buttons = main('checklist', 'Open the checklist') + other('broken', 'Report a problem');
    }

    document.getElementById('trip-title').textContent = title;
    document.getElementById('trip-text').textContent = text;
    const box = document.getElementById('trip-actions');
    box.innerHTML = buttons;

    const actions = {
        calendar: () => { location.hash = 'calendar'; },
        change: () => openTripEditor(trip),
        broken: () => bootstrap.Modal.getOrCreateInstance(document.getElementById('addIssueModal')).show(),
        checklist: () => { location.hash = 'stock'; }
    };
    box.querySelectorAll('[data-trip-action]').forEach(btn => {
        btn.addEventListener('click', actions[btn.dataset.tripAction]);
    });
}

/** At the house, WiFi and the last guests' note come first. */
function arrangeHome(staying) {
    const stack = document.getElementById('home-stack');
    const order = staying
        ? ['home-wifi', 'home-notes', 'home-today', 'home-bring', 'install-card']
        : ['home-today', 'home-bring', 'home-notes', 'home-wifi', 'install-card'];
    if (stack.dataset.order === String(staying)) return;
    stack.dataset.order = String(staying);
    order.forEach(id => stack.append(document.getElementById(id)));
}

function startStatusListener() {
    if (unsubStatus) unsubStatus();

    unsubStatus = onSnapshot(doc(db, 'house', 'status'), (docSnap) => {
        houseStatus = docSnap.exists() ? docSnap.data() : null;
        renderHouse();
    });
}

function renderHouse() {
    const line = document.getElementById('widget-status');
    const section = document.getElementById('home-bring');
    section.classList.toggle('d-none', !houseStatus);
    if (!houseStatus) {
        line.textContent = 'Not checked yet';
        return;
    }

    const missing = SUPPLY_KEYS.filter(k => houseStatus.supplies?.[k] !== true);
    const open = missing.filter(k => !offerFor(houseStatus, k));
    line.textContent = missing.length
        ? `${numberWord(missing.length)} thing${missing.length === 1 ? '' : 's'} missing`
        : 'Fully stocked';

    document.getElementById('bring-text').textContent = !missing.length
        ? 'Nothing this time. The house is fully stocked.'
        : open.length
            ? 'The house is running out of these. Say what you’ll bring, so nobody buys it twice.'
            : 'Everything is taken care of. Thank you!';
    document.getElementById('bring-list').innerHTML = missing.map(k => `
        <li><b>${escapeHtml(supplyLabel(k))}</b>${offerHtml(houseStatus, k, supplyLabel(k))}</li>`).join('');
}

function startIssuesListener() {
    if (unsubIssues) unsubIssues();

    unsubIssues = onSnapshot(query(collection(db, 'complaints')), (snapshot) => {
        const isAdmin = ADMIN_EMAILS.includes(currentUser?.email);
        let count = 0;
        snapshot.forEach(docSnap => {
            const issue = docSnap.data();
            // A report still waiting for approval is only visible to its author and Ben.
            const visible = isAdmin || issue.userEmail === currentUser?.email;
            if (issue.status === 'approved' || issue.status === 'fix_pending' || (issue.status === 'pending' && visible)) count++;
        });

        document.getElementById('widget-issues').textContent = count
            ? `${numberWord(count)} repair${count === 1 ? '' : 's'} open`
            : 'Nothing to fix';
    });
}
