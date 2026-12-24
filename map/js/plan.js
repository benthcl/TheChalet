import { floorPlanSvg } from './seed.js';

export function mountPlan(canvasEl, { onSelect, store }) {
    canvasEl.innerHTML = floorPlanSvg();
    const svg = canvasEl.querySelector('svg');

    svg.querySelectorAll('.room').forEach(el => {
        el.addEventListener('click', () => {
            const id = el.dataset.location;
            if (id) onSelect(id);
        });
    });

    function setActive(locationId) {
        const room = store.getRoomAncestor(locationId);
        const roomId = room?.planPath || room?.id || null;
        svg.querySelectorAll('.room').forEach(el => {
            el.classList.toggle('active', el.dataset.location === roomId);
        });
    }

    function refreshCounts() {
        store.getLocations()
            .filter(l => !l.parentId)
            .forEach(room => {
                const el = svg.querySelector(`#count-${room.planPath || room.id}`);
                if (!el) return;
                const n = store.countItemsUnder(room.id);
                el.textContent = n > 0 ? `${n} item${n === 1 ? '' : 's'}` : '';
            });
    }

    refreshCounts();

    return { setActive, refreshCounts };
}
