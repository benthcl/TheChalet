const STORAGE_KEY = 'chalet.theme';

export function getStoredTheme() {
    try {
        const t = localStorage.getItem(STORAGE_KEY);
        return t === 'dark' || t === 'light' ? t : 'light';
    } catch {
        return 'light';
    }
}

export function applyTheme(theme) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = next === 'dark' ? '#121a16' : '#1f3d32';
    syncThemeToggleUi(next);
    return next;
}

export function setTheme(theme) {
    const next = applyTheme(theme);
    try {
        localStorage.setItem(STORAGE_KEY, next);
    } catch { /* ignore */ }
    return next;
}

export function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    return setTheme(current === 'dark' ? 'light' : 'dark');
}

export function initTheme() {
    return applyTheme(getStoredTheme());
}

function syncThemeToggleUi(theme) {
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    const dark = theme === 'dark';
    btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    btn.setAttribute('title', dark ? 'Light mode' : 'Dark mode');
    const icon = btn.querySelector('i');
    if (icon) {
        icon.className = dark ? 'bi bi-sun-fill' : 'bi bi-moon-stars-fill';
    }
}
