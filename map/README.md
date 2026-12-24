# Chalet Map (spatial inventory)

Separate 2D floor-plan app for tracking **where things are stored** in the chalet.

It lives under `map/` so you can develop and iterate **without** touching the live family portal. The root site does **not** link here yet.

## Run locally

From the repo root (modules need HTTP — not `file://`):

```bash
python -m http.server 5173
```

Then open: **http://localhost:5173/map/**

(Or `npx serve -p 5173` if Node is installed.)

Click **Dev open (no auth)** — works fully offline with localStorage. Do not use email login if you see “connection failed”; that path needs Firebase network access.

If the browser shows connection failed to localhost, the static server is not running — start the command above from the repo root first.

## Modes

| Flag | File | Meaning |
|------|------|---------|
| `DEV_OPEN = true` | `js/config.js` | “Dev open” button skips Firebase Auth |
| `USE_FIRESTORE = false` | `js/config.js` | Locations/items in **localStorage** only |

Default is **local-first**: safe without new Firestore security rules. Seed data loads once into `localStorage` keys `chalet.map.locations` / `chalet.map.items`.

To use the shared Firebase project:

1. Add Firestore rules for `house_locations` and `house_items`.
2. Set `USE_FIRESTORE = true` in `js/config.js`.
3. Clear local seed or migrate manually if needed.

## Data model

- `house_locations/{id}` — `{ name, parentId, type: room|closet|drawer|shelf|zone, planPath?, sort }`
- `house_items/{id}` — `{ name, locationId, notes?, updatedAt?, updatedBy? }`

Stable IDs (e.g. `kitchen.under-sink`) are meant to survive a future low-poly 3D skin.

## Deploy

- **Portal only:** keep deploying the GitHub Pages root as today; ignore `map/` or leave it unlinked.
- **Optional map URL later:** `https://benthcl.github.io/TheChalet/map/` once you are ready to share.

## Roadmap (not in this slice)

- Accurate measured floor plan
- Admin rename/delete of locations
- Three.js room shells with wall opacity (same location IDs)
- Deep link from Stockroom
