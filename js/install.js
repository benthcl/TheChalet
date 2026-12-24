// "Install the app" help: native prompt on Android/desktop Chrome, picture steps elsewhere.
// `beforeinstallprompt` can fire before modules load, so index.html stashes it on window.
const DISMISS_KEY = 'chalet.installDismissed';

const ua = navigator.userAgent;
// iPadOS reports itself as a Mac, but Macs have no touch points.
const isIos = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(ua);

function isInstalled() {
    return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

function isDismissed() {
    try {
        return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
        return false;
    }
}

function syncInstallUi() {
    const available = !isInstalled() && (isIos || isAndroid || Boolean(window.chaletInstallPrompt));
    document.getElementById('install-card')?.classList.toggle('d-none', !available || isDismissed());
    document.getElementById('more-install')?.classList.toggle('d-none', !available);
}

function showSteps() {
    document.getElementById('install-steps-ios')?.classList.toggle('d-none', !isIos);
    document.getElementById('install-steps-android')?.classList.toggle('d-none', isIos);
    bootstrap.Modal.getOrCreateInstance(document.getElementById('installModal')).show();
}

async function startInstall() {
    const prompt = window.chaletInstallPrompt;
    if (!prompt) {
        showSteps();
        return;
    }
    // The browser allows each prompt to be used once.
    window.chaletInstallPrompt = null;
    try {
        await prompt.prompt();
        await prompt.userChoice;
    } catch {
        showSteps();
    }
    syncInstallUi();
}

export function initInstall() {
    document.querySelectorAll('[data-install]').forEach(btn => btn.addEventListener('click', startInstall));

    document.getElementById('install-dismiss')?.addEventListener('click', () => {
        try {
            localStorage.setItem(DISMISS_KEY, '1');
        } catch { /* ignore */ }
        document.getElementById('install-card')?.classList.add('d-none');
    });

    window.addEventListener('chalet:installable', syncInstallUi);
    window.addEventListener('appinstalled', () => {
        window.chaletInstallPrompt = null;
        document.getElementById('install-card')?.classList.add('d-none');
        document.getElementById('more-install')?.classList.add('d-none');
    });

    syncInstallUi();
}
