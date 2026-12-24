import { collection, addDoc, query, orderBy, onSnapshot, serverTimestamp, doc, updateDoc, deleteDoc, increment, getDoc, arrayUnion, arrayRemove, deleteField } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { ref, uploadBytes, getDownloadURL } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js';
import { db, storage, auth, ADMIN_EMAILS, familyName } from './config.js';

let unsubscribe = null;
let boardFilter = 'open'; // 'open' | 'resolved'
let cachedUser = null;
let lastDocs = [];

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function isAdmin(email) {
    return ADMIN_EMAILS.includes(email);
}

async function compressAndUpload(file, folder) {
    if (!file) return null;
    let fileToUpload = file;
    try {
        fileToUpload = await imageCompression(file, {
            maxSizeMB: 1,
            maxWidthOrHeight: 1920,
            useWebWorker: true
        });
    } catch (error) {
        console.error('Error compressing image:', error);
    }
    const storageRef = ref(storage, `${folder}/${Date.now()}-${fileToUpload.name || 'photo.jpg'}`);
    await uploadBytes(storageRef, fileToUpload);
    return getDownloadURL(storageRef);
}

function statusBadges(data) {
    const bits = [];
    if (data.status === 'pending') {
        bits.push('<span class="tag tag-wait">Waiting for Ben’s OK</span>');
    }
    if (data.status === 'fix_pending') {
        bits.push(`<span class="tag tag-wait">Fix to confirm</span>`);
    }
    if (data.status === 'resolved') {
        bits.push(`<span class="tag tag-done">Fixed</span>`);
    }
    return bits.join(' ');
}

function resolveControls(data, id, currentUser) {
    const admin = isAdmin(currentUser.email);

    if (data.status === 'approved') {
        return `
        <div class="mt-3">
            <button type="button" onclick="window.openResolveModal('${id}')" class="btn btn-line w-100">
                I’ve fixed it
            </button>
        </div>`;
    }

    if (data.status === 'fix_pending') {
        const who = familyName(data.resolvedByEmail);
        const note = (data.resolutionNote || '').trim();
        let html = `
        <div class="issue-resolve-claim mt-3">
            <div class="fw-semibold mb-1">${escapeHtml(who)} says this is fixed</div>
            ${note ? `<div class="mb-2">“${escapeHtml(note)}”</div>` : ''}
            ${data.resolutionImageUrl ? `<button type="button" class="btn btn-link btn-sm px-0 mb-2" onclick="window.openLightbox('${escapeHtml(data.resolutionImageUrl)}', 'Fixed photo')">View fixed photo</button>` : ''}
        </div>`;
        if (admin) {
            html += `
            <div class="d-flex gap-2 mt-2">
                <button type="button" onclick="window.confirmResolution('${id}')" class="btn btn-main btn-small flex-grow-1">Confirm fixed</button>
                <button type="button" onclick="window.rejectResolution('${id}')" class="btn btn-line btn-small">Not yet</button>
            </div>`;
        } else {
            html += `<div class="muted">Waiting for Ben to confirm.</div>`;
        }
        return html;
    }

    if (data.status === 'resolved') {
        const who = familyName(data.resolvedByEmail);
        const note = (data.resolutionNote || '').trim();
        return `
        <div class="issue-resolve-done mt-3">
            <div class="fixed-by"><i class="bi bi-check-circle-fill" aria-hidden="true"></i>Fixed by ${escapeHtml(who)}</div>
            ${note ? `<div class="mt-1">“${escapeHtml(note)}”</div>` : ''}
            ${data.resolutionImageUrl ? `<button type="button" class="btn btn-link btn-sm px-0 mt-1" onclick="window.openLightbox('${escapeHtml(data.resolutionImageUrl)}', 'Fixed photo')">View fixed photo</button>` : ''}
            ${reactionsBlock(data, id, currentUser)}
        </div>`;
    }

    return '';
}

const QUICK_REACTIONS = ['Nice one!', 'Legend', 'Thanks!', 'Well done'];

function formatReactionTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function reactionsBlock(data, id, currentUser) {
    const reactions = Array.isArray(data.reactions) ? data.reactions : [];
    const admin = isAdmin(currentUser.email);

    const list = reactions.length
        ? reactions.map(r => {
            const canDelete = admin || r.userEmail === currentUser.email;
            const del = canDelete
                ? `<button type="button" class="issue-reaction-del" aria-label="Remove" onclick="window.deleteIssueReaction('${id}', '${escapeHtml(r.id)}')">&times;</button>`
                : '';
            return `
            <div class="issue-reaction">
                <div class="issue-reaction-body">
                    <span class="issue-reaction-who">${escapeHtml(familyName(r.userEmail))}</span>
                    <span class="issue-reaction-text">${escapeHtml(r.text)}</span>
                </div>
                <div class="issue-reaction-meta">
                    <span>${escapeHtml(formatReactionTime(r.at))}</span>
                    ${del}
                </div>
            </div>`;
        }).join('')
        : `<div class="muted">Say thank you.</div>`;

    const chips = QUICK_REACTIONS.map(t =>
        `<button type="button" class="issue-reaction-chip" onclick="window.addIssueReaction('${id}', '${escapeHtml(t)}')">${escapeHtml(t)}</button>`
    ).join('');

    return `
    <div class="issue-reactions mt-3">
        <div class="issue-reaction-list">${list}</div>
        <div class="issue-reaction-chips mb-2">${chips}</div>
        <div class="issue-reaction-compose">
            <input type="text" class="form-control" id="reaction-input-${id}" maxlength="80" placeholder="Write a few words" aria-label="Your message" onkeydown="if(event.key==='Enter'){event.preventDefault();window.submitIssueReaction('${id}')}">
            <button type="button" class="btn btn-main btn-small" onclick="window.submitIssueReaction('${id}')">Post</button>
        </div>
    </div>`;
}

function renderIssueCard(documentSnapshot, currentUser) {
    const data = documentSnapshot.data();
    const id = documentSnapshot.id;
    const admin = isAdmin(currentUser.email);
    const isAuthor = data.userEmail === currentUser.email;

    // Visibility
    if (data.status === 'pending' && !admin && !isAuthor) return '';
    if (boardFilter === 'resolved' && data.status !== 'resolved') return '';
    if (boardFilter === 'open' && data.status === 'resolved') return '';

    let author = familyName(data.userEmail);
    if (data.isAnonymous) author = admin || isAuthor ? `${author} (name hidden)` : 'A family member';
    const when = data.timestamp?.toDate?.().toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

    const votedBy = data.votedBy || [];
    const downvotedBy = data.downvotedBy || [];
    const vote = (direction, voters, icon, label) => {
        const on = voters.includes(currentUser.email);
        return `<button type="button" onclick="window.castVote('${id}', '${direction}')" class="vote" aria-pressed="${on}" aria-label="${label}, ${voters.length}" ${data.status === 'resolved' ? 'disabled' : ''}><i class="bi ${icon}${on ? '-fill' : ''}" aria-hidden="true"></i>${voters.length}</button>`;
    };

    const photo = data.imageUrl
        ? `<button type="button" class="report-photo" onclick="window.openLightbox('${escapeHtml(data.imageUrl)}', '')" aria-label="See the photo larger"><img src="${escapeHtml(data.imageUrl)}" alt="Photo of the problem" loading="lazy"></button>`
        : '';
    const adminControls = admin ? `
        <div class="report-admin">
            ${data.status === 'pending' ? `<button type="button" onclick="window.approveIssue('${id}')" class="btn btn-main btn-small">Approve</button>` : ''}
            <button type="button" onclick="window.deleteIssue('${id}')" class="btn btn-line btn-small">Delete</button>
        </div>` : '';

    return `
        <article class="card-white report">
            ${photo}
            <div class="report-body">
                <div class="report-tags"><span class="report-type">${escapeHtml(data.category)}</span>${statusBadges(data)}</div>
                <h2>${escapeHtml(data.title)}</h2>
                <p>${escapeHtml(data.description)}</p>
                <div class="report-foot">
                    <span class="muted">${escapeHtml([author, when].filter(Boolean).join(', '))}</span>
                    <span class="votes">${vote('up', votedBy, 'bi-hand-thumbs-up', 'Me too')}${vote('down', downvotedBy, 'bi-hand-thumbs-down', 'Not a problem')}</span>
                </div>
                ${resolveControls(data, id, currentUser)}
                ${adminControls}
            </div>
        </article>`;
}

function paintBoard() {
    const list = document.getElementById('complaints-list');
    if (!list || !cachedUser) return;

    let html = '';
    lastDocs.forEach((documentSnapshot) => {
        html += renderIssueCard(documentSnapshot, cachedUser);
    });

    list.innerHTML = html || `<p class="card-white board-empty">${boardFilter === 'resolved' ? 'Nothing fixed yet.' : 'Nothing to fix. All is well at the chalet.'}</p>`;
}

function wireBoardFilters() {
    document.querySelectorAll('[data-board-filter]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.boardFilter === boardFilter);
        btn.onclick = () => {
            boardFilter = btn.dataset.boardFilter;
            document.querySelectorAll('[data-board-filter]').forEach(b => {
                b.classList.toggle('active', b.dataset.boardFilter === boardFilter);
            });
            paintBoard();
        };
    });
}

export function initIssues(currentUser) {
    cachedUser = currentUser;
    wireBoardFilters();

    const q = query(collection(db, 'complaints'), orderBy('timestamp', 'desc'));

    if (unsubscribe) unsubscribe();

    unsubscribe = onSnapshot(q, (snapshot) => {
        lastDocs = snapshot.docs;
        paintBoard();
    });
}

export function cleanupIssues() {
    if (unsubscribe) unsubscribe();
    cachedUser = null;
    lastDocs = [];
}

// --- FORM HANDLING ---
const complaintForm = document.getElementById('complaint-form');
if (complaintForm) {
    complaintForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        if (!auth.currentUser) {
            return Swal.fire({
                title: 'Hold on!',
                text: 'You need to be logged in to do that.',
                icon: 'warning'
            });
        }
        
        const submitBtn = complaintForm.querySelector('button[type="submit"]');
        submitBtn.disabled = true; 
        submitBtn.textContent = 'Uploading...';
        
        const title = document.getElementById('complaintTitle').value;
        const cat = document.getElementById('complaintCategory').value;
        const desc = document.getElementById('complaintDescription').value;
        const anon = document.getElementById('anonymousCheck').checked;
        const originalFile = document.getElementById('complaintFile').files[0];

        try {
            const imageUrl = await compressAndUpload(originalFile, 'issues');
            
            await addDoc(collection(db, 'complaints'), {
                title, category: cat, description: desc, isAnonymous: anon,
                imageUrl, votes: 0, votedBy: [], downvotedBy: [],
                status: 'pending', timestamp: serverTimestamp(), userEmail: auth.currentUser.email
            });
            
            if (window.bootstrap) bootstrap.Modal.getInstance(document.getElementById('addIssueModal'))?.hide();
            complaintForm.reset();
            submitBtn.disabled = false; 
            submitBtn.textContent = 'Send report';

            Swal.fire({
                title: 'Submitted!',
                text: 'Your report is waiting for Ben to approve it.',
                icon: 'success',
                timer: 3500,
                showConfirmButton: false
            });
        } catch (error) { 
            Swal.fire({
                title: 'Upload Failed',
                text: error.message,
                icon: 'error'
            });
            submitBtn.disabled = false; 
            submitBtn.textContent = 'Send report';
        }
    });
}

const resolveForm = document.getElementById('resolve-form');
if (resolveForm) {
    resolveForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!auth.currentUser) return;

        const issueId = document.getElementById('resolveIssueId').value;
        if (!issueId) return;

        const note = document.getElementById('resolveNote').value.trim();
        const file = document.getElementById('resolveFile').files[0];
        const submitBtn = document.getElementById('resolveSubmitBtn');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving…';

        try {
            const issueRef = doc(db, 'complaints', issueId);
            const snap = await getDoc(issueRef);
            if (!snap.exists() || snap.data().status !== 'approved') {
                throw new Error('This issue is not open for fixing right now.');
            }

            const resolutionImageUrl = await compressAndUpload(file, 'resolutions');

            await updateDoc(issueRef, {
                status: 'fix_pending',
                resolvedByEmail: auth.currentUser.email,
                resolutionNote: note,
                resolutionImageUrl: resolutionImageUrl || null,
                resolvedClaimedAt: serverTimestamp()
            });

            bootstrap.Modal.getInstance(document.getElementById('resolveIssueModal'))?.hide();
            resolveForm.reset();
            Swal.fire({
                title: 'Logged as fixed',
                text: 'Ben will check it and close it.',
                icon: 'success',
                timer: 2400,
                showConfirmButton: false
            });
        } catch (error) {
            Swal.fire({
                title: 'Could not save',
                text: error.message,
                icon: 'error'
            });
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Mark as fixed';
        }
    });
}

// --- GLOBAL WINDOW FUNCTIONS ---
window.castVote = async (id, direction) => {
    if (!auth.currentUser) {
        return Swal.fire({
            title: 'Hold on!',
            text: 'You need to be logged in to vote.',
            icon: 'warning'
        });
    }
    
    const issueRef = doc(db, 'complaints', id);
    const issueSnap = await getDoc(issueRef);
    if (!issueSnap.exists()) return;

        const data = issueSnap.data();
    if (data.status === 'resolved') return;

        const myEmail = auth.currentUser.email;
    const votedBy = data.votedBy || [];
    const downvotedBy = data.downvotedBy || [];
    const hasUp = votedBy.includes(myEmail);
    const hasDown = downvotedBy.includes(myEmail);

    const updates = {};

    if (direction === 'up') {
        if (hasUp) {
            updates.votes = increment(-1);
            updates.votedBy = arrayRemove(myEmail);
        } else {
            updates.votes = increment(hasDown ? 2 : 1);
            updates.votedBy = arrayUnion(myEmail);
            if (hasDown) updates.downvotedBy = arrayRemove(myEmail);
        }
    } else {
        if (hasDown) {
            updates.votes = increment(1);
            updates.downvotedBy = arrayRemove(myEmail);
        } else {
            updates.votes = increment(hasUp ? -2 : -1);
            updates.downvotedBy = arrayUnion(myEmail);
            if (hasUp) updates.votedBy = arrayRemove(myEmail);
        }
    }

    await updateDoc(issueRef, updates);
};

window.toggleVote = (id) => window.castVote(id, 'up');

window.openResolveModal = (id) => {
    const idInput = document.getElementById('resolveIssueId');
    const form = document.getElementById('resolve-form');
    if (idInput) idInput.value = id;
    form?.reset();
    if (idInput) idInput.value = id;
    new bootstrap.Modal(document.getElementById('resolveIssueModal')).show();
};

window.approveIssue = async (id) => {
    if (!auth.currentUser || !isAdmin(auth.currentUser.email)) return;
    await updateDoc(doc(db, 'complaints', id), { status: 'approved' });
    Swal.fire({
        title: 'Approved',
        icon: 'success',
        timer: 1500,
        showConfirmButton: false
    });
};

window.confirmResolution = async (id) => {
    if (!auth.currentUser || !isAdmin(auth.currentUser.email)) return;

    const issueRef = doc(db, 'complaints', id);
    const snap = await getDoc(issueRef);
    if (!snap.exists()) return;
    const data = snap.data();
    if (data.status !== 'fix_pending' || !data.resolvedByEmail) return;

    const result = await Swal.fire({
        title: `Confirm ${familyName(data.resolvedByEmail)} fixed it?`,
        text: data.title || '',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Yes, it’s fixed'
    });
    if (!result.isConfirmed) return;

    await updateDoc(issueRef, {
        status: 'resolved',
        resolvedAt: serverTimestamp(),
        resolutionConfirmedBy: auth.currentUser.email
    });

    Swal.fire({
        title: 'Resolved!',
        text: `${familyName(data.resolvedByEmail)} gets the credit.`,
        icon: 'success',
        timer: 2400,
        showConfirmButton: false
    });
};

window.rejectResolution = async (id) => {
    if (!auth.currentUser || !isAdmin(auth.currentUser.email)) return;

    const result = await Swal.fire({
        title: 'Not fixed yet?',
        text: 'This puts the issue back on the open board.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Send back to open'
    });
    if (!result.isConfirmed) return;

    await updateDoc(doc(db, 'complaints', id), {
        status: 'approved',
        resolvedByEmail: deleteField(),
        resolutionNote: deleteField(),
        resolutionImageUrl: deleteField(),
        resolvedClaimedAt: deleteField()
    });

    Swal.fire({
        title: 'Back on the board',
        icon: 'success',
        timer: 1600,
        showConfirmButton: false
    });
};

window.deleteIssue = async (id) => {
    if (!auth.currentUser || !isAdmin(auth.currentUser.email)) return;
    const result = await Swal.fire({
        title: 'Delete this issue?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Delete'
    });
    if (result.isConfirmed) await deleteDoc(doc(db, 'complaints', id));
};

window.submitIssueReaction = (id) => {
    const input = document.getElementById(`reaction-input-${id}`);
    const text = input?.value?.trim() || '';
    if (!text) return;
    window.addIssueReaction(id, text);
};

window.addIssueReaction = async (id, text) => {
    if (!auth.currentUser) {
        return Swal.fire({
            title: 'Hold on!',
            text: 'Log in to leave a reaction.',
            icon: 'warning'
        });
    }

    const clean = String(text || '').trim().slice(0, 80);
    if (!clean) return;

    const issueRef = doc(db, 'complaints', id);
    const snap = await getDoc(issueRef);
    if (!snap.exists() || snap.data().status !== 'resolved') return;

    const reaction = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        userEmail: auth.currentUser.email,
        text: clean,
        at: new Date().toISOString()
    };

    await updateDoc(issueRef, { reactions: arrayUnion(reaction) });

    const input = document.getElementById(`reaction-input-${id}`);
    if (input) input.value = '';
};

window.deleteIssueReaction = async (issueId, reactionId) => {
    if (!auth.currentUser) return;

    const issueRef = doc(db, 'complaints', issueId);
    const snap = await getDoc(issueRef);
    if (!snap.exists()) return;

    const data = snap.data();
    const reactions = Array.isArray(data.reactions) ? data.reactions : [];
    const target = reactions.find(r => r.id === reactionId);
    if (!target) return;

    const allowed = isAdmin(auth.currentUser.email) || target.userEmail === auth.currentUser.email;
    if (!allowed) return;

    await updateDoc(issueRef, {
        reactions: reactions.filter(r => r.id !== reactionId)
    });
};
