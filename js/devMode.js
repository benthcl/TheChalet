import { ADMIN_EMAILS } from './config.js';

const STORAGE_KEY = 'chalet.devMode';

const DEFAULTS = {
    enabled: false,
    emailsToSelf: true,
    subjectPrefix: true
};

/** Local copies share the real family data, so family emails are always muted there. */
export const IS_LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

function normalizeEmail(email) {
    return String(email || '').toLowerCase().trim();
}

function readRaw() {
    if (IS_LOCAL) return { ...DEFAULTS, enabled: true };
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return { ...DEFAULTS };
        const parsed = JSON.parse(raw);
        return {
            enabled: Boolean(parsed.enabled),
            emailsToSelf: parsed.emailsToSelf !== false,
            subjectPrefix: parsed.subjectPrefix !== false
        };
    } catch {
        return { ...DEFAULTS };
    }
}

export function canUseDevMode(email) {
    if (!email) return false;
    const lower = normalizeEmail(email);
    return ADMIN_EMAILS.some(a => normalizeEmail(a) === lower);
}

export function getDevSettings() {
    return readRaw();
}

export function isDevMode() {
    return readRaw().enabled;
}

export function setDevSettings(partial) {
    const next = { ...readRaw(), ...partial };
    const enabled = Boolean(next.enabled);
    // When on, always mute family mail + [DEV] prefix (no extra toggles).
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
        enabled,
        emailsToSelf: true,
        subjectPrefix: true
    }));
    return getDevSettings();
}

/** Flip developer mode on/off. Returns the new settings. */
export function toggleDevMode() {
    return setDevSettings({ enabled: !isDevMode() });
}

/** When emails-to-self is on, only admins receive notify mail. */
export function resolveNotifyRecipients(fullList) {
    const settings = readRaw();
    const list = (fullList || []).map(normalizeEmail).filter(Boolean);
    if (!settings.enabled || !settings.emailsToSelf) return list;

    const admins = (ADMIN_EMAILS || []).map(normalizeEmail).filter(Boolean);
    const narrowed = list.filter(e => admins.includes(e));
    return narrowed.length ? narrowed : admins;
}

export function applyDevSubject(subject) {
    const settings = readRaw();
    if (!settings.enabled || !settings.subjectPrefix) return subject || '';
    const s = String(subject || '');
    if (s.startsWith('[DEV]')) return s;
    return `[DEV] ${s}`;
}

export function isDevNotifyActive() {
    const s = readRaw();
    return s.enabled && s.emailsToSelf;
}
