# Mossvale · Alpha 0.3.0

A single-player sandbox for desktop and mobile browsers. Gather resources and craft tools in Survival, or fly and build with 63 blocks in Creative. The interface is in English.

**[Download the standalone HTML](https://github.com/maksimsoklubut-lang/Minecraft-Html-full/raw/refs/heads/main/dist/Mossvale.html)** and open it in a browser with JavaScript enabled. The file contains the game, textures, sounds and fonts.

![Starter valley](assets/valley.webp)

## Play

Select **New World → Survival → Create & Play** to start gathering resources. Use **Natural** terrain to find ores. **Superflat** has a stone foundation without ore deposits. Type a numeric or text seed, or leave the field blank for a random world. Seed **12345** on Natural terrain includes the lake house.

**Play** resumes the latest world. With no previous saves, it starts the lakeside Creative world. **My Worlds** lists saved worlds and handles backups. Earlier saves open in Creative.

### Survive a night

Pick **New World → Survival**, set **Start time** to **Night**, then choose **Create & Play**. For a quick first encounter, choose **Natural** with seed **53** or **Superflat** and look ahead. On Natural terrain the first Duskling will look for open ground nearby. A sound and a direction hint warn you when one gets close.

- Aim at a Duskling within 3.5 blocks. Hold the left mouse button, or hold **Attack** on a phone. The **Break** button changes as you aim. If the browser does not capture the mouse, use separate clicks. Walls block attacks.
- Three hits defeat a Duskling. Make room for one Glowstone in your inventory. Place it with **Use** or right-click. The **Protected** indicator appears at night within six blocks of a Lamp or Glowstone.
- Dusklings vanish at dawn. **Settings → Night creatures** turns encounters on or off. Creative stays peaceful. Placed lights and gathered items persist across saves. Creatures reset when you reopen the world or respawn.

### Your first tools

1. Aim at the nearby oak and hold **Break** or the left mouse button to collect three logs. Drops go straight to your backpack.
2. Open **Inventory** and select **Oak Planks** three times, then **Stick** and **Crafting Table** once each. Green recipes are available now. The small arrow cycles through wood or fuel options.
3. Aim at the ground and press **Use** or right-click to place the table. Use it again to craft a **Wooden Pickaxe**.
4. Mine stone to get cobblestone. At the table, three cobblestone and two sticks make a stone pickaxe. Eight cobblestone make a furnace. Mine iron ore with the stone pickaxe and smelt it using a log or coal. An iron pickaxe can collect gold and diamonds.
5. Eat apples or turn the nearby hay into wheat and then bread. Food restores hunger and lets you regenerate health. Watch your air underwater and avoid long falls. You keep your items when you respawn.

Select a stack, then a destination to move or swap items. Check **Split stack** first to move half. Place and use a chest to store up to 27 stacks. Empty it before mining it. Crafting and smelting are instant in this version. One coal can smelt eight items in a batch.

### Run the folder version

Use Node.js 20 or newer. The game has no install step.

```sh
npm start
```

Open [the local game](http://127.0.0.1:8080/).

The folder version uses ES modules and workers, so serve it over HTTP or HTTPS. For a single portable file, run `npm run portable` and open the resulting `Mossvale.html` in a browser. Local-file support for workers and persistent storage varies by browser. If the file viewer on a phone does not run JavaScript, use the browser with the hosted folder version.

### Android and restricted file viewers

Open the single HTML file in a browser that runs JavaScript. The game automatically runs generation in small batches on the main thread if module workers are missing, blocked or unresponsive.

When WebGL 2 is unavailable the game switches to a software renderer. You can also choose **Settings → Compatibility mode → Done** on the title screen before pressing **Play**. This mode uses a lower resolution, two chunks of view distance, simplified water and lighting, and omits ambient rabbits, butterflies and particle effects. Dusklings and protective lights work in both modes. The world format, inventory and controls stay the same.

If a viewer blocks browser storage, the world is temporary. Choose **Save & Quit → Export World** to download a backup if the viewer allows downloads. Check that the file exists before leaving. Restore it using **My Worlds → Import**. If saving is still unavailable, select **Play Once** and export again before leaving.

For persistent saves use a regular browser with IndexedDB enabled and a stable URL. Export important worlds before changing browser or file location.

### Phone on the same trusted Wi-Fi

Start the local server with the computer's LAN address as the host. For example, if the computer's address is 192.168.1.42, use one of these commands.

- PowerShell — `$env:HOST="192.168.1.42"; npm start`
- macOS or Linux — `HOST=192.168.1.42 npm start`

Then visit `http://192.168.1.42:8080/` on the phone. The development server serves game assets and scripts only. Stop it with Ctrl+C. For hosting on a static HTTPS server, copy index.html, main.js, style.css, touch.css, sw.js and the assets, src and vendor directories. No original archives are needed at runtime.

The service worker caches a complete offline copy after the first successful load on HTTPS or localhost. Bump the cache version in sw.js whenever publishing a new build. Plain HTTP over a LAN generally requires the server to stay online.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Move and look | WASD and mouse, drag if unlocked | Stick and drag the scene |
| Sprint | Hold Ctrl | Push stick fully forward |
| Jump or fly up | Space | Jump |
| Sneak or fly down | Shift | Down |
| Toggle flight in Creative | F or double Space | Fly |
| Mine | Hold left mouse | Hold Break |
| Attack a Duskling | Aim and hold left mouse | Aim and hold Attack |
| Place a block, eat or open a station | Right click | Use in Survival, Place in Creative |
| Pick a block in Creative | Middle click | Select it in Inventory |
| Select slot | 1–9 or wheel | Tap the hotbar |
| Inventory | E | Inventory |
| Pause | Esc | Pause button |
| Performance overlay | F3 | Desktop only |

Aim within six blocks. Hold Shift or Down to build against a workstation. In Creative, select a slot in Inventory, then a block. Select Water to target water directly. Workstations and chests are decorative in Creative.

## Saves

IndexedDB stores the seed, mode, player, time, hotbar and changed blocks in this browser profile. Survival saves also include health, hunger, air, tool wear, backpack and chest contents. Saves are local to the origin and device. Autosave runs every 15 seconds and on pause. Use **Save & Quit** before closing. Export JSON backups through **My Worlds** before clearing site data or changing addresses. Import creates a new copy. Java Edition worlds are incompatible with this format.

## Performance

- 16 × 16 × 256 chunks held in typed arrays. A bounded worker pool builds nearby chunks first and transfers completed geometry to the renderer.
- Hidden faces are discarded. Greedy meshing merges equally lit faces and preserves texture repeats. The atlas uses isolated mip levels and nearest filtering.
- Underground faces are skipped until digging or moving below ground. Editing rebuilds the dirty chunk and any affected neighbors. Distant GPU buffers are disposed.
- Both renderers show up to four Dusklings. WebGL batches the models into one draw call. Software mode skips offscreen creatures and stops upward rays above the highest loaded block.
- Lamps and Glowstone are indexed by chunk. The four nearest sources within 32 blocks cast warm light. Every loaded source provides protection, including across chunk boundaries. Light and protection use a simple radial falloff and range respectively, so walls do not block them.
- The HUD reuses unchanged slot icons and only redraws the health, hunger and air meters when the displayed values change.
- Settings include a 2–9 chunk radius, adaptive resolution, field of view, clouds, animals, sensitivity, sound and the daylight cycle. Lower the radius first if memory is tight.

## Development

`npm test` runs the dependency-free Node tests for generation, meshing, movement, picking, crafting, storage, survival mechanics, night encounters, lighting and save validation. Rebuild the downloadable file with `node tools/portable.js dist/Mossvale.html` when publishing changes. See [TODO.md](TODO.md) and [CHANGELOG.md](CHANGELOG.md) for scope and known limitations.

The original multipart archives remain unchanged. The small runtime atlas and selected OGG samples were prepared from the supplied 1.12.2 resources. See tools/assets.py for optional regeneration instructions. The menu panorama is a rendering of the starter valley. The game engine, interface, terrain and saves are implemented in JavaScript. No Java installation is required.

Three.js r169 and Jersey 10 are bundled locally. Their licenses are in vendor/. Third-party resources remain the property of their respective owners. This is an independent personal project, unaffiliated with Mojang or Microsoft.
