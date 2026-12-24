// WiFi card on Home. Details live in Firestore (house/wifi), never in the page source:
// this repo and the published site are public.
import { doc, onSnapshot, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { db } from './config.js';
import { canUseDevMode as isAdmin } from './devMode.js';

let unsubWifi = null;
let current = { network: '', password: '' };

const wifiDoc = () => doc(db, 'house', 'wifi');

function render(placeholder) {
    const network = document.getElementById('wifi-network');
    const password = document.getElementById('wifi-password');
    if (network) network.textContent = current.network || placeholder;
    if (password) password.textContent = current.password || placeholder;
    document.getElementById('wifi-copy')?.classList.toggle('d-none', !current.password);
}

function toast(icon, title) {
    Swal.fire({ toast: true, position: 'top-end', icon, title, showConfirmButton: false, timer: 1800 });
}

async function copyPassword() {
    try {
        await navigator.clipboard.writeText(current.password);
        toast('success', 'Password copied');
    } catch {
        toast('error', 'Could not copy');
    }
}

async function editWifi() {
    const { value } = await Swal.fire({
        title: 'WiFi details',
        html: `
            <input id="wifi-edit-network" class="form-control rounded-4 p-3 mb-3" placeholder="Network name" aria-label="Network name" autocomplete="off" autocapitalize="off" spellcheck="false">
            <input id="wifi-edit-password" class="form-control rounded-4 p-3" placeholder="Password" aria-label="Password" autocomplete="off" autocapitalize="off" spellcheck="false">`,
        showCancelButton: true,
        confirmButtonText: 'Save',
        confirmButtonColor: '#1f3d32',
        customClass: { popup: 'glass-panel' },
        didOpen: () => {
            document.getElementById('wifi-edit-network').value = current.network;
            document.getElementById('wifi-edit-password').value = current.password;
        },
        preConfirm: () => {
            const network = document.getElementById('wifi-edit-network').value.trim();
            const password = document.getElementById('wifi-edit-password').value;
            if (!network || !password) {
                Swal.showValidationMessage('Fill in both the network and the password.');
                return false;
            }
            return { network, password };
        }
    });
    if (!value) return;

    try {
        await setDoc(wifiDoc(), { ...value, updatedAt: serverTimestamp() });
        toast('success', 'WiFi details saved');
    } catch (err) {
        console.error('Saving WiFi details failed:', err);
        toast('error', 'Could not save WiFi details');
    }
}

document.getElementById('wifi-copy')?.addEventListener('click', copyPassword);
document.getElementById('wifi-edit')?.addEventListener('click', editWifi);

export function initWifi(user) {
    cleanupWifi();
    document.getElementById('wifi-edit')?.classList.toggle('d-none', !isAdmin(user.email));
    unsubWifi = onSnapshot(wifiDoc(), (snap) => {
        const data = snap.exists() ? snap.data() : {};
        current = { network: data.network || '', password: data.password || '' };
        render('Not set yet');
    }, (err) => {
        console.error('Loading WiFi details failed:', err);
        current = { network: '', password: '' };
        render('Unavailable');
    });
}

/** Also wipes the details from the page, so nothing is left behind after logout. */
export function cleanupWifi() {
    if (unsubWifi) unsubWifi();
    unsubWifi = null;
    current = { network: '', password: '' };
    render('…');
    document.getElementById('wifi-edit')?.classList.add('d-none');
}
