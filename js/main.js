import { initHome } from './home.js';
import { signInWithEmailAndPassword, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { auth, familyName } from './config.js';
import { initIssues, cleanupIssues } from './issues.js';
import { initCalendar, cleanupCalendar, refreshCalendar } from './calendar.js';
import { initStock, cleanupStock, refreshStockAccess } from './stock.js';
import { initWeather, refreshWeatherView, cleanupWeather } from './weather.js';
import {
    canUseDevMode,
    toggleDevMode,
    isDevMode,
    IS_LOCAL
} from './devMode.js';
import { initTheme, toggleTheme } from './theme.js';
import { initInstall } from './install.js';
import { initWifi, cleanupWifi } from './wifi.js';

initTheme();
initInstall();

const SECTION_GROUPS = {
    home: null,
    calendar: 'stay',
    weather: 'stay',
    stock: 'stay',
    issues: 'family',
    gallery: 'family'
    // leaderboard is paused: leaving it out makes #leaderboard open Home
};

// DOM ELEMENTS
const loginScreen = document.getElementById('login-screen');
const dashboard = document.getElementById('dashboard');

function syncDevModeUi(userEmail) {
    const navItem = document.getElementById('dev-mode-nav-item');
    const btn = document.getElementById('dev-mode-button');
    const banner = document.getElementById('dev-mode-banner');
    const admin = canUseDevMode(userEmail);

    if (navItem) navItem.classList.toggle('d-none', !admin);
    document.getElementById('more-dev')?.classList.toggle('d-none', !admin);
    if (!admin) {
        if (banner) banner.classList.add('d-none');
        if (btn) btn.classList.remove('is-on');
        return;
    }

    const on = isDevMode();
    if (btn) {
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.title = on ? 'Developer mode on — click to turn off' : 'Developer mode off — click to turn on';
    }
    if (banner) banner.classList.toggle('d-none', !on);
    const moreState = document.getElementById('more-dev-state');
    if (moreState) moreState.textContent = on ? 'On' : 'Off';
}

function setActiveNav(section) {
    document.querySelectorAll('.nav-link').forEach(n => n.classList.remove('active'));
    document.querySelectorAll('.dropdown-item').forEach(n => n.classList.remove('active'));

    const group = SECTION_GROUPS[section];
    if (group) {
        document.querySelector(`[data-nav-group="${group}"]`)?.classList.add('active');
        document.querySelector(`.dropdown-item[data-section="${section}"]`)?.classList.add('active');
    } else {
        document.querySelector(`.nav-link[data-section="${section}"]`)?.classList.add('active');
    }

    // Phone tab bar: sections without their own tab live under "More".
    const tab = document.querySelector(`.tab-item[data-tab="${section}"]`)
        || document.querySelector('.tab-item[data-tab="more"]');
    document.querySelectorAll('.tab-item').forEach(t => {
        t.classList.toggle('active', t === tab);
        if (t === tab) t.setAttribute('aria-current', 'page');
        else t.removeAttribute('aria-current');
    });
}

/** Section named in the address, e.g. #stock. Unknown or missing means home. */
function sectionFromHash() {
    const name = location.hash.slice(1);
    return Object.hasOwn(SECTION_GROUPS, name) ? name : 'home';
}

/** Open a section through the address, so Back and direct links work. */
function goTo(section) {
    if (sectionFromHash() === section) showSection(section);
    else location.hash = section;
}

function closeOverlays() {
    document.querySelectorAll('.modal.show').forEach(el => bootstrap.Modal.getInstance(el)?.hide());
    const sheet = document.getElementById('more-sheet');
    if (sheet) bootstrap.Offcanvas.getInstance(sheet)?.hide();
    window.closeLightbox();
}

function showSection(section) {
    if (!section) return;
    setActiveNav(section);

    document.querySelectorAll('.dashboard-section').forEach(s => s.classList.add('d-none'));
    const targetSection = document.getElementById(`${section}-section`);
    if (!targetSection) return;

    targetSection.classList.remove('d-none');
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (section === 'calendar') refreshCalendar();
    if (section === 'weather') refreshWeatherView();
    if (section === 'stock') refreshStockAccess();
}

// AUTH LISTENER
onAuthStateChanged(auth, (user) => {
    if (user) {
        if (loginScreen) loginScreen.classList.add('d-none');
        if (dashboard) dashboard.classList.remove('d-none');
        const userDisplay = document.getElementById('user-display-email');
        if (userDisplay) userDisplay.textContent = familyName(user.email);
        const moreUser = document.getElementById('more-user');
        if (moreUser) moreUser.textContent = `Signed in as ${familyName(user.email)}`;

        syncDevModeUi(user.email);

        // One part failing must not leave the others loading forever.
        [
            () => initIssues(user),
            () => initCalendar(user),
            () => initStock(user),
            () => initHome(user),
            () => initWeather(),
            () => initWifi(user),
            () => showSection(sectionFromHash())
        ].forEach(start => {
            try {
                start();
            } catch (err) {
                console.error('Part of the page failed to start:', err);
            }
        });
    } else {
        if (loginScreen) loginScreen.classList.remove('d-none');
        if (dashboard) dashboard.classList.add('d-none');

        syncDevModeUi(null);

        cleanupIssues();
        cleanupCalendar();
        cleanupStock();
        cleanupWeather();
        cleanupWifi();
    }
});

// LOGIN
document.getElementById('login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
        await signInWithEmailAndPassword(
            auth,
            document.getElementById('loginEmail').value,
            document.getElementById('loginPassword').value
        );
    } catch (error) {
        const message = error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password' || error.code === 'auth/user-not-found'
            ? 'Incorrect email or password.'
            : (error.message || 'Something went wrong.');
        Swal.fire({
            title: 'Login Failed',
            text: message,
            icon: 'error',
            confirmButtonColor: '#1f3d32',
            confirmButtonText: 'Try Again',
            customClass: { popup: 'glass-panel' }
        });
    }
});

// LOGOUT
document.getElementById('logout-button')?.addEventListener('click', () => signOut(auth));

document.getElementById('dev-mode-button')?.addEventListener('click', () => {
    if (!canUseDevMode(auth.currentUser?.email)) return;
    if (IS_LOCAL) {
        Swal.fire({ toast: true, position: 'top-end', icon: 'info', title: 'Always on when running locally', showConfirmButton: false, timer: 2200 });
        return;
    }
    const next = toggleDevMode();
    syncDevModeUi(auth.currentUser?.email);
    Swal.fire({
        toast: true,
        position: 'top-end',
        icon: next.enabled ? 'info' : 'success',
        title: next.enabled
            ? 'Dev mode on — emails only to you'
            : 'Dev mode off — family emails restored',
        showConfirmButton: false,
        timer: 2200
    });
});

document.getElementById('theme-toggle')?.addEventListener('click', () => {
    toggleTheme();
});

// NAVIGATION
document.querySelectorAll('[data-section]').forEach(link => {
    link.addEventListener('click', (e) => {
        e.preventDefault();
        goTo(link.dataset.section);
    });
});

window.addEventListener('hashchange', () => {
    if (!auth.currentUser) return;
    closeOverlays();
    showSection(sectionFromHash());
});

setActiveNav('home');

// "More" rows that reuse the buttons in the top menu
document.querySelectorAll('[data-proxy]').forEach(row => {
    row.addEventListener('click', () => document.getElementById(row.dataset.proxy)?.click());
});

// Offline notice
function syncOffline() {
    document.getElementById('offline-banner')?.classList.toggle('d-none', navigator.onLine);
}
window.addEventListener('online', syncOffline);
window.addEventListener('offline', syncOffline);
syncOffline();

// Close mobile navbar on link click / outside tap
document.addEventListener('DOMContentLoaded', () => {
    const navLinks = document.querySelectorAll('.navbar-nav .nav-link, .navbar-nav .dropdown-item');
    const navCollapse = document.getElementById('navbarNav');
    if (!navCollapse || typeof bootstrap === 'undefined') return;

    const bsCollapse = bootstrap.Collapse.getOrCreateInstance(navCollapse, { toggle: false });

    navLinks.forEach(link => {
        link.addEventListener('click', () => {
            if (navCollapse.classList.contains('show') && link.dataset.section) bsCollapse.hide();
        });
    });

    document.addEventListener('click', (e) => {
        if (!navCollapse.contains(e.target) && !e.target.closest('.navbar-toggler') && navCollapse.classList.contains('show')) {
            bsCollapse.hide();
        }
    });
});

// --- LIGHTBOX LOGIC ---
window.openLightbox = (src, caption) => {
    const lightbox = document.getElementById('lightbox');
    const img = document.getElementById('lightbox-img');
    const cap = document.getElementById('lightbox-caption');

    if (lightbox && img) {
        img.src = src;
        if (cap) cap.textContent = caption || '';
        lightbox.classList.add('active');
    }
};

window.closeLightbox = () => {
    const lightbox = document.getElementById('lightbox');
    if (lightbox) lightbox.classList.remove('active');
};

// PWA — relative path works on localhost and GitHub Pages (/TheChalet/)
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((err) => {
            console.warn('Service worker registration failed:', err);
        });
    });
}
