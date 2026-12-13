# Changelog

## 0.7.0 — Weather

- Added **Auto**, **Clear**, **Rain** and **Snow** in New World and Pause → Settings. Auto follows the world seed and turns rain to snow at Y 86. Pause shows the local forecast.
- Saved the weather choice and timer with each world, including JSON exports. Older worlds start in Auto.
- Added rain, splashes and drifting snow in WebGL and Canvas 2D. Shelter stops precipitation and dampens the rain sound from the supplied audio archive.
- Rain waters exposed crops at planting and halves the remaining growth time for dry crops in loaded areas. The benefit lasts through harvest.
- Reused particle buffers and cached roof heights. The global **Weather particles** switch lets players hide precipitation while keeping the weather cycle and its effects on crops.
- Added a Compatibility mode switch to the pause settings. Players can change renderers without leaving the world.

## 0.6.0 — Vegetable garden

- Added carrots and potatoes to new and existing Survival worlds. Aim a wooden hoe at grass to find vegetables, plant them directly and harvest three from each ripe plant.
- Added nine recipe variants for baked potatoes, reusable bowls and vegetable stew. The furnace can bake eight potatoes with one coal. Eating stew restores up to eight hunger points and returns the bowl.
- Updated new Lakeside Farm worlds with mixed crops, starter ingredients and a second furnace. Start with 12 of 20 hunger points and collect a baked potato from the furnace on the left to make your first meal.
- Added touch labels for tilling, planting, harvesting and eating. Aiming at farmland with a raw vegetable lets you plant it safely.
- Added sounds for eating and tilling. Quick taps on recipes work immediately after opening the menu or rotating the phone.
- Grouped simultaneous crop updates into one mesh request per affected chunk. Changes between growth stages leave neighboring chunks alone.
- Added crop and food checks to save imports. Older wheat fields retain their growth timers. The new textures fit in the existing 256 × 256 atlas.

## 0.5.0 — Lost packs

- Added single-item and whole-stack drops to the Survival inventory on phones and desktop. Q drops one item and Shift + Q drops the stack.
- Added gravity, floating in water, stack merging, automatic pickup, a pickup sound and visible items when mined resources overflow a full backpack.
- Added **Keep items on death** to new Survival worlds and the pause settings. Existing worlds default to keeping their items. When disabled, items stay in a recoverable pack and a gold arrow guides you back.
- Saved and validated dropped items, pack contents, tool wear and the death rule. Recovering a full pack can take multiple trips if you have little space.
- Batched drops into a single WebGL draw and reused the software depth buffer to hide items behind terrain. Updated the folder cache and standalone HTML.

## 0.4.0 — Wheat and furnaces

- Added Lakeside Farm to the Survival terrain selector. It starts beside an irrigated field with a working furnace, supplies and a pier.
- Added wooden hoes, farmland, wheat seeds and four stages of wheat growth in Survival. Water near a new planting halves its growing time. Ripe plants yield wheat and extra seeds.
- Added timed smelting with a progress bar, a lit furnace texture, efficient coal batches and a Collect button. Finished items wait for space in your bag.
- Saved growth, remaining smelting time and uncollected output with each world. Added checks for timers and block positions during import. Existing Survival saves gain empty queues automatically.
- Kept crops and furnaces working outside the visible area without loading distant chunks. Added protection for planted soil and occupied furnaces, including during respawn.
- Updated the mobile and desktop controls guide, the standalone download and the offline cache for the folder version.

## 0.3.0 — Nightfall

- Added the Duskling, an original night creature with animated movement, a windup before contact and three health points. Added directional warnings, sound cues, touch targeting and a Glowstone reward.
- Added a Morning or Night choice for new worlds. Night creatures are optional in Settings and only appear in Survival.
- Added warm lighting and a six-block protection radius around Lamps and Glowstone. The HUD shows when you are protected.
- Shared the animated creature model between WebGL and the software renderer. Batched WebGL geometry and reused a depth buffer for visible software creatures.
- Reduced software ray traversal above terrain and tall builds. Added tests for attacks, occlusion, lighting, chunk eviction and software rendering.

## 0.2.0 — Survival and crafting

- Added Survival and Creative choices to New World. Play still resumes the latest world or opens a Creative starter world.
- Added health, hunger, air, food, fall damage, drowning, starvation and respawning with your items. New Survival worlds have oak, hay and three starting apples.
- Added timed mining, tool requirements, durability, automatic collection, a 36-slot inventory and stack splitting.
- Added 63 recipe variants including alternative wood and fuel choices. Craft at a table, smelt with logs or coal and store supplies in chests.
- Saved Survival progress with each world. Added manual export and temporary import when browser storage fails. Older Creative saves remain compatible.
- Reused unchanged inventory icons, reduced HUD updates and prevented touches on Use from activating recipes behind the button.
- Included a downloadable standalone build in dist and updated the folder version's offline cache.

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
