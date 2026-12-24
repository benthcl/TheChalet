/**
 * Seed locations for the schematic floor plan.
 * IDs are stable — later 3D meshes should reuse the same keys.
 */
export const SEED_LOCATIONS = [
    { id: 'living', name: 'Living room', parentId: null, type: 'room', planPath: 'living', sort: 10 },
    { id: 'kitchen', name: 'Kitchen', parentId: null, type: 'room', planPath: 'kitchen', sort: 20 },
    { id: 'hallway', name: 'Hallway', parentId: null, type: 'room', planPath: 'hallway', sort: 30 },
    { id: 'bedroom-1', name: 'Bedroom 1', parentId: null, type: 'room', planPath: 'bedroom-1', sort: 40 },
    { id: 'bedroom-2', name: 'Bedroom 2', parentId: null, type: 'room', planPath: 'bedroom-2', sort: 50 },
    { id: 'bathroom', name: 'Bathroom', parentId: null, type: 'room', planPath: 'bathroom', sort: 60 },
    { id: 'ski-cupboard', name: 'Ski cupboard', parentId: null, type: 'room', planPath: 'ski-cupboard', sort: 70 },

    { id: 'kitchen.under-sink', name: 'Under sink', parentId: 'kitchen', type: 'closet', sort: 1 },
    { id: 'kitchen.top-drawer', name: 'Top drawer', parentId: 'kitchen', type: 'drawer', sort: 2 },
    { id: 'kitchen.pantry', name: 'Pantry shelf', parentId: 'kitchen', type: 'shelf', sort: 3 },
    { id: 'living.fireplace', name: 'By fireplace', parentId: 'living', type: 'zone', sort: 1 },
    { id: 'hallway.top-drawer', name: 'Hall drawer', parentId: 'hallway', type: 'drawer', sort: 1 },
    { id: 'ski-cupboard.boots', name: 'Boot shelf', parentId: 'ski-cupboard', type: 'shelf', sort: 1 },
    { id: 'bathroom.cabinet', name: 'Mirror cabinet', parentId: 'bathroom', type: 'closet', sort: 1 }
];

export const SEED_ITEMS = [
    { id: 'item-matches', name: 'Matches', locationId: 'living.fireplace', notes: 'Keep dry' },
    { id: 'item-logs', name: 'Logs', locationId: 'living.fireplace', notes: '' },
    { id: 'item-tabs', name: 'Dishwasher tabs', locationId: 'kitchen.under-sink', notes: '' },
    { id: 'item-batteries', name: 'Batteries', locationId: 'hallway.top-drawer', notes: 'AA / AAA' },
    { id: 'item-skis', name: 'Spare poles', locationId: 'ski-cupboard.boots', notes: '' }
];

/** Inline schematic SVG — approximate rooms; refine with real measurements later. */
export function floorPlanSvg() {
    return `
<svg viewBox="0 0 640 420" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Chalet floor plan">
  <rect x="8" y="8" width="624" height="404" rx="12" fill="none" stroke="currentColor" stroke-opacity="0.15" stroke-width="2"/>

  <path class="room" id="living" data-location="living" d="M24 24 H360 V250 H24 Z"/>
  <text class="room-label" x="192" y="140" text-anchor="middle">Living</text>
  <text class="count-badge" id="count-living" x="192" y="158" text-anchor="middle"></text>

  <path class="room" id="kitchen" data-location="kitchen" d="M360 24 H616 V160 H360 Z"/>
  <text class="room-label" x="488" y="90" text-anchor="middle">Kitchen</text>
  <text class="count-badge" id="count-kitchen" x="488" y="108" text-anchor="middle"></text>

  <path class="room" id="hallway" data-location="hallway" d="M360 160 H480 V250 H360 Z"/>
  <text class="room-label" x="420" y="210" text-anchor="middle">Hall</text>
  <text class="count-badge" id="count-hallway" x="420" y="228" text-anchor="middle"></text>

  <path class="room" id="ski-cupboard" data-location="ski-cupboard" d="M480 160 H616 V250 H480 Z"/>
  <text class="room-label" x="548" y="200" text-anchor="middle">Ski</text>
  <text class="count-badge" id="count-ski-cupboard" x="548" y="218" text-anchor="middle"></text>

  <path class="room" id="bedroom-1" data-location="bedroom-1" d="M24 250 H220 V396 H24 Z"/>
  <text class="room-label" x="122" y="328" text-anchor="middle">Bedroom 1</text>
  <text class="count-badge" id="count-bedroom-1" x="122" y="346" text-anchor="middle"></text>

  <path class="room" id="bedroom-2" data-location="bedroom-2" d="M220 250 H420 V396 H220 Z"/>
  <text class="room-label" x="320" y="328" text-anchor="middle">Bedroom 2</text>
  <text class="count-badge" id="count-bedroom-2" x="320" y="346" text-anchor="middle"></text>

  <path class="room" id="bathroom" data-location="bathroom" d="M420 250 H616 V396 H420 Z"/>
  <text class="room-label" x="518" y="328" text-anchor="middle">Bathroom</text>
  <text class="count-badge" id="count-bathroom" x="518" y="346" text-anchor="middle"></text>
</svg>`;
}
