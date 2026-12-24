import { DEV_OPEN, USE_FIRESTORE, STORAGE_KEYS, getFirebase } from './config.js';
import { createStore } from './store.js';
import { mountPlan } from './plan.js';

const store = createStore();
let selectedId = null;
let planApi = null;

const loginScreen = document.getElementById('login-screen');
const appScreen = document.getElementById('app-screen');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const devOpenBtn = document.getElementById('dev-open-btn');
const modeBadge = document.getElementById('mode-badge');
const themeToggle = document.getElementById('theme-toggle');
const logoutBtn = document.getElementById('logout-btn');
const searchInput = document.getElementById('item-search');

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function showApp(email) {
    store.setUser(email || 'dev');
    loginScreen.classList.add('hidden');
    appScreen.classList.remove('hidden');
    modeBadge.textContent = `${store.modeLabel()}${email === 'dev' ? ' · dev' : ''}`;
    bootMap().catch((err) => {
        console.error(err);
        loginError.textContent = err.message || 'Failed to load map';
        loginError.hidden = false;
        showLogin();
    });
}

function showLogin() {
    appScreen.classList.add('hidden');
    loginScreen.classList.remove('hidden');
}

async function bootMap() {
    await store.ensureSeeded();
    const canvas = document.getElementById('plan-canvas');
    planApi = mountPlan(canvas, {
        store,
        onSelect: (id) => selectLocation(id)
    });
    renderPanel();
    updateThemeIcon();
}

function selectLocation(id) {
    selectedId = id;
    planApi?.setActive(id);
    document.getElementById('search-results').classList.add('hidden');
    searchInput.value = '';
    renderPanel();
}

function renderPanel() {
    const empty = document.getElementById('panel-empty');
    const detail = document.getElementById('panel-detail');
    const addChildForm = document.getElementById('add-child-form');

    if (!selectedId) {
        empty.classList.remove('hidden');
        detail.classList.add('hidden');
        return;
    }

    const loc = store.getLocation(selectedId);
    if (!loc) {
        empty.classList.remove('hidden');
        detail.classList.add('hidden');
        return;
    }

    empty.classList.add('hidden');
    detail.classList.remove('hidden');
    addChildForm.classList.add('hidden');

    document.getElementById('loc-type').textContent = loc.type || 'place';
    document.getElementById('loc-name').textContent = loc.name;
    document.getElementById('plan-hint').textContent = loc.name;

    const backBtn = document.getElementById('loc-back');
    if (loc.parentId) {
        backBtn.classList.remove('hidden');
        backBtn.onclick = () => selectLocation(loc.parentId);
    } else {
        backBtn.classList.add('hidden');
    }

    const children = store.getChildren(loc.id);
    const childList = document.getElementById('child-list');
    childList.innerHTML = children.length
        ? children.map(c => {
            const n = store.getItemsAt(c.id).length;
            return `<li>
                <div>
                    <button type="button" class="spot-link" data-id="${escapeHtml(c.id)}">${escapeHtml(c.name)}</button>
                    <div class="spot-meta">${escapeHtml(c.type)}${n ? ` · ${n} item${n === 1 ? '' : 's'}` : ''}</div>
                </div>
            </li>`;
        }).join('')
        : `<li class="spot-meta" style="background:transparent;border:none;padding-left:0">No nested spots yet.</li>`;

    childList.querySelectorAll('.spot-link').forEach(btn => {
        btn.addEventListener('click', () => selectLocation(btn.dataset.id));
    });

    const itemList = document.getElementById('item-list');
    const here = store.getItemsAt(loc.id);
    itemList.innerHTML = here.length
        ? here.map(item => `<li>
            <div>
                <div class="spot-link" style="cursor:default">${escapeHtml(item.name)}</div>
                ${item.notes ? `<div class="item-meta">${escapeHtml(item.notes)}</div>` : ''}
            </div>
            <div class="item-actions">
                <button type="button" title="Move" data-move="${escapeHtml(item.id)}"><i class="bi bi-arrow-left-right"></i></button>
                <button type="button" title="Delete" data-del="${escapeHtml(item.id)}"><i class="bi bi-trash"></i></button>
            </div>
        </li>`).join('')
        : `<li class="spot-meta" style="background:transparent;border:none;padding-left:0">Nothing stored here yet.</li>`;

    itemList.querySelectorAll('[data-del]').forEach(btn => {
        btn.addEventListener('click', async () => {
            await store.deleteItem(btn.dataset.del);
            planApi?.refreshCounts();
            renderPanel();
        });
    });

    itemList.querySelectorAll('[data-move]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const locs = store.getLocations();
            const choices = locs.map(l => `${l.id} — ${l.name}`).join('\n');
            const next = window.prompt(`Move to location id:\n\n${choices}`, selectedId || '');
            if (!next) return;
            const id = next.split('—')[0].trim();
            if (!store.getLocation(id)) {
                window.alert('Unknown location id');
                return;
            }
            await store.moveItem(btn.dataset.move, id);
            planApi?.refreshCounts();
            selectLocation(id);
        });
    });

    planApi?.refreshCounts();
}

function renderSearch(query) {
    const box = document.getElementById('search-results');
    const list = document.getElementById('search-list');
    const detail = document.getElementById('panel-detail');
    const empty = document.getElementById('panel-empty');
    const q = query.trim();

    if (!q) {
        box.classList.add('hidden');
        if (selectedId) {
            detail.classList.remove('hidden');
            empty.classList.add('hidden');
        } else {
            empty.classList.remove('hidden');
            detail.classList.add('hidden');
        }
        return;
    }

    const hits = store.searchItems(q);
    empty.classList.add('hidden');
    detail.classList.add('hidden');
    box.classList.remove('hidden');

    list.innerHTML = hits.length
        ? hits.map(h => `<li>
            <div>
                <button type="button" class="jump-link" data-loc="${escapeHtml(h.locationId)}">${escapeHtml(h.name)}</button>
                <div class="item-meta">${escapeHtml(h.location?.name || h.locationId)}${h.notes ? ` · ${escapeHtml(h.notes)}` : ''}</div>
            </div>
        </li>`).join('')
        : `<li class="spot-meta" style="background:transparent;border:none;padding-left:0">No matches.</li>`;

    list.querySelectorAll('.jump-link').forEach(btn => {
        btn.addEventListener('click', () => {
            searchInput.value = '';
            box.classList.add('hidden');
            selectLocation(btn.dataset.loc);
        });
    });
}

function updateThemeIcon() {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    themeToggle.innerHTML = dark ? '<i class="bi bi-sun"></i>' : '<i class="bi bi-moon"></i>';
}

loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.hidden = true;
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    try {
        const { auth } = await getFirebase();
        const { signInWithEmailAndPassword } = await import('https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js');
        const cred = await signInWithEmailAndPassword(auth, email, password);
        localStorage.setItem(STORAGE_KEYS.session, 'auth');
        showApp(cred.user.email);
    } catch (err) {
        console.error(err);
        loginError.textContent = err.code === 'auth/network-request-failed'
            ? 'Connection failed — use Dev open for offline local work.'
            : (err.message || 'Sign-in failed');
        loginError.hidden = false;
    }
});

devOpenBtn.addEventListener('click', () => {
    if (!DEV_OPEN) return;
    localStorage.setItem(STORAGE_KEYS.session, 'dev');
    showApp('dev');
});

if (!DEV_OPEN) {
    devOpenBtn.classList.add('hidden');
}

logoutBtn.addEventListener('click', async () => {
    localStorage.removeItem(STORAGE_KEYS.session);
    try {
        const { auth } = await getFirebase();
        const { signOut } = await import('https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js');
        await signOut(auth);
    } catch { /* offline / never signed in */ }
    selectedId = null;
    showLogin();
});

themeToggle.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('chalet.theme', next);
    updateThemeIcon();
});

document.getElementById('add-child-btn').addEventListener('click', () => {
    document.getElementById('add-child-form').classList.remove('hidden');
    document.getElementById('child-name').focus();
});

document.getElementById('cancel-child').addEventListener('click', () => {
    document.getElementById('add-child-form').classList.add('hidden');
});

document.getElementById('add-child-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!selectedId) return;
    const name = document.getElementById('child-name').value;
    const type = document.getElementById('child-type').value;
    await store.addChildLocation(selectedId, name, type);
    e.target.reset();
    e.target.classList.add('hidden');
    renderPanel();
});

document.getElementById('add-item-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!selectedId) return;
    const name = document.getElementById('item-name').value;
    const notes = document.getElementById('item-notes').value;
    await store.addItem(selectedId, name, notes);
    e.target.reset();
    planApi?.refreshCounts();
    renderPanel();
});

searchInput.addEventListener('input', () => renderSearch(searchInput.value));

/* Session restore — Dev open never touches the network */
const session = localStorage.getItem(STORAGE_KEYS.session);
if (session === 'dev' && DEV_OPEN) {
    showApp('dev');
} else if (session === 'auth' || !DEV_OPEN) {
    getFirebase()
        .then(async ({ auth }) => {
            const { onAuthStateChanged } = await import('https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js');
            onAuthStateChanged(auth, (user) => {
                if (user) showApp(user.email);
                else showLogin();
            });
        })
        .catch(() => {
            loginError.textContent = 'Connection failed — use Dev open for offline local work.';
            loginError.hidden = false;
            showLogin();
        });
} else {
    showLogin();
}

void USE_FIRESTORE;
