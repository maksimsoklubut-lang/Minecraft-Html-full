# Changelog

## 0.1.1 — Mobile compatibility

- Recover from missing, blocked, failed or stalled module workers by processing chunk jobs in small batches on the main thread.
- Render the playable voxel world through Canvas 2D when WebGL 2 is unavailable. The title screen also offers a manual compatibility switch.
- Show a specific startup error if loading still fails. Updated the offline cache for the new modules.

## 0.1.0 — Creative alpha

- Added an English title screen, controls reference, world manager and graphics settings.
- Added deterministic terrain, a starter cabin, editable natural and flat worlds, ambient rabbits and butterflies, and a 20-minute day cycle.
- Added first-person movement, swimming, flight, collision, picking, building, a searchable 60-block palette and a nine-slot hotbar.
- Added animated water, block fragments, material sounds and multitouch controls.
- Added worker-based streaming, mesh merging, underground culling, adaptive resolution and F3 metrics.
- Added local saves with JSON export and import, an offline cache and an optional portable HTML build.
