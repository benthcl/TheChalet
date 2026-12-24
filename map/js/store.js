import { USE_FIRESTORE, STORAGE_KEYS, getFirebase } from './config.js';
import { SEED_LOCATIONS, SEED_ITEMS } from './seed.js';

function readLocal(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

function writeLocal(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
}

function slugify(name, parentId) {
    const base = String(name)
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'spot';
    return parentId ? `${parentId}.${base}` : base;
}

function uid(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createStore() {
    let locations = [];
    let items = [];
    let userEmail = null;

    async function firestoreApi() {
        const { db } = await getFirebase();
        const fs = await import('https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js');
        return { db, ...fs };
    }

    async function ensureSeeded() {
        if (USE_FIRESTORE) {
            const { db, collection, doc, getDocs, setDoc, serverTimestamp } = await firestoreApi();
            const locSnap = await getDocs(collection(db, 'house_locations'));
            if (locSnap.empty) {
                for (const loc of SEED_LOCATIONS) {
                    await setDoc(doc(db, 'house_locations', loc.id), loc);
                }
                for (const item of SEED_ITEMS) {
                    await setDoc(doc(db, 'house_items', item.id), {
                        ...item,
                        updatedAt: serverTimestamp(),
                        updatedBy: userEmail || 'seed'
                    });
                }
            }
            await reload();
            return;
        }

        locations = readLocal(STORAGE_KEYS.locations, null);
        items = readLocal(STORAGE_KEYS.items, null);
        if (!locations || !locations.length) {
            locations = structuredClone(SEED_LOCATIONS);
            writeLocal(STORAGE_KEYS.locations, locations);
        }
        if (!items || !items.length) {
            items = structuredClone(SEED_ITEMS);
            writeLocal(STORAGE_KEYS.items, items);
        }
    }

    async function reload() {
        if (!USE_FIRESTORE) {
            locations = readLocal(STORAGE_KEYS.locations, structuredClone(SEED_LOCATIONS));
            items = readLocal(STORAGE_KEYS.items, structuredClone(SEED_ITEMS));
            return;
        }
        const { db, collection, getDocs } = await firestoreApi();
        const [locSnap, itemSnap] = await Promise.all([
            getDocs(collection(db, 'house_locations')),
            getDocs(collection(db, 'house_items'))
        ]);
        locations = locSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        items = itemSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    }

    function persistLocal() {
        writeLocal(STORAGE_KEYS.locations, locations);
        writeLocal(STORAGE_KEYS.items, items);
    }

    function getLocations() {
        return [...locations].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name));
    }

    function getLocation(id) {
        return locations.find(l => l.id === id) || null;
    }

    function getChildren(parentId) {
        return getLocations().filter(l => l.parentId === parentId);
    }

    function getRoomAncestor(id) {
        let cur = getLocation(id);
        while (cur && cur.parentId) cur = getLocation(cur.parentId);
        return cur;
    }

    function getItemsAt(locationId) {
        return items.filter(i => i.locationId === locationId)
            .sort((a, b) => a.name.localeCompare(b.name));
    }

    function countItemsUnder(locationId) {
        const ids = new Set([locationId]);
        let changed = true;
        while (changed) {
            changed = false;
            for (const loc of locations) {
                if (loc.parentId && ids.has(loc.parentId) && !ids.has(loc.id)) {
                    ids.add(loc.id);
                    changed = true;
                }
            }
        }
        return items.filter(i => ids.has(i.locationId)).length;
    }

    function searchItems(query) {
        const q = String(query || '').trim().toLowerCase();
        if (!q) return [];
        return items
            .filter(i => i.name.toLowerCase().includes(q) || (i.notes || '').toLowerCase().includes(q))
            .map(i => ({
                ...i,
                location: getLocation(i.locationId)
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
    }

    async function addChildLocation(parentId, name, type) {
        const parent = getLocation(parentId);
        if (!parent) throw new Error('Parent location missing');
        let id = slugify(name, parentId);
        if (getLocation(id)) id = `${id}-${Math.random().toString(36).slice(2, 5)}`;
        const loc = {
            id,
            name: name.trim(),
            parentId,
            type: type || 'zone',
            sort: getChildren(parentId).length + 1
        };
        if (USE_FIRESTORE) {
            const { db, doc, setDoc } = await firestoreApi();
            await setDoc(doc(db, 'house_locations', id), loc);
            await reload();
        } else {
            locations.push(loc);
            persistLocal();
        }
        return loc;
    }

    async function addItem(locationId, name, notes = '') {
        if (!getLocation(locationId)) throw new Error('Location missing');
        const id = uid('item');
        const item = {
            id,
            name: name.trim(),
            locationId,
            notes: (notes || '').trim(),
            updatedBy: userEmail || 'local'
        };
        if (USE_FIRESTORE) {
            const { db, doc, setDoc, serverTimestamp } = await firestoreApi();
            await setDoc(doc(db, 'house_items', id), {
                ...item,
                updatedAt: serverTimestamp()
            });
            await reload();
        } else {
            items.push(item);
            persistLocal();
        }
        return item;
    }

    async function moveItem(itemId, locationId) {
        const item = items.find(i => i.id === itemId);
        if (!item) throw new Error('Item missing');
        if (!getLocation(locationId)) throw new Error('Location missing');
        if (USE_FIRESTORE) {
            const { db, doc, setDoc, serverTimestamp } = await firestoreApi();
            await setDoc(doc(db, 'house_items', itemId), {
                ...item,
                locationId,
                updatedAt: serverTimestamp(),
                updatedBy: userEmail || 'local'
            }, { merge: true });
            await reload();
        } else {
            item.locationId = locationId;
            persistLocal();
        }
    }

    async function deleteItem(itemId) {
        if (USE_FIRESTORE) {
            const { db, doc, deleteDoc } = await firestoreApi();
            await deleteDoc(doc(db, 'house_items', itemId));
            await reload();
        } else {
            items = items.filter(i => i.id !== itemId);
            persistLocal();
        }
    }

    function setUser(email) {
        userEmail = email;
    }

    function modeLabel() {
        return USE_FIRESTORE ? 'firestore' : 'local';
    }

    return {
        ensureSeeded,
        reload,
        getLocations,
        getLocation,
        getChildren,
        getRoomAncestor,
        getItemsAt,
        countItemsUnder,
        searchItems,
        addChildLocation,
        addItem,
        moveItem,
        deleteItem,
        setUser,
        modeLabel
    };
}
