# Mossvale · Alpha 0.1.1

A single-player creative sandbox for modern browsers on desktop and mobile. Explore a seeded valley, build with 60 blocks, and keep multiple local worlds. The interface is in English.

![Starter valley](assets/valley.webp)

## Play

Use Node.js 20 or newer. The game has no install step.

```sh
npm start
```

Open [the local game](http://127.0.0.1:8080/). Use **Play** to enter the lakeside starter world or resume your latest save. **My Worlds → New World** accepts numeric or text seeds and includes Superflat terrain. Use seed **12345** for the lake house.

The folder version uses ES modules and workers, so serve it over HTTP or HTTPS. For a single portable file, run `npm run portable` and open the resulting `Mossvale.html` in a browser. Local-file support for workers and persistent storage varies by browser. If the file viewer on a phone does not run JavaScript, use the browser with the hosted folder version.

### Android and restricted file viewers

Open the single HTML file in a browser that runs JavaScript. Version 0.1.1 automatically runs generation in small batches on the main thread if module workers are missing, blocked or unresponsive.

When WebGL 2 is unavailable the game switches to a software renderer. You can also choose **Settings → Compatibility mode → Done** on the title screen before pressing **Play**. This mode uses a lower resolution, two chunks of view distance, simplified water and lighting, and omits wildlife and particle effects. The world format, inventory and controls stay the same.

If a viewer blocks browser storage the world is temporary. For persistent saves use a regular browser with IndexedDB enabled and a stable URL. Check **My Worlds** and export important worlds before changing browser or file location.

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
| Toggle flight | F or double Space | Fly |
| Break or place | Left or right click | Break or Place |
| Copy targeted block | Middle click | Select it in Inventory |
| Select slot | 1–9 or wheel | Tap the hotbar |
| Inventory | E | Inventory |
| Pause | Esc | Pause button |
| Performance overlay | F3 | Desktop only |

Aim within six blocks. Hold to repeat. In the inventory, select a slot, then a block. Select Water to target water directly.

## Saves

IndexedDB stores the seed, player, time, hotbar and changed blocks in this browser profile. Saves are local to the origin and device. Autosave runs every 15 seconds and on pause. Use **Save & Quit** before closing. Export JSON backups through **My Worlds** before clearing site data or changing addresses. Import creates a new copy. Java Edition worlds are incompatible with this format.

## Performance

- 16 × 16 × 256 chunks held in typed arrays. A bounded worker pool builds nearby chunks first and transfers completed geometry to the renderer.
- Hidden faces are discarded. Greedy meshing merges equally lit faces and preserves texture repeats. The atlas uses isolated mip levels and nearest filtering.
- Underground faces are skipped until digging or moving below ground. Editing rebuilds the dirty chunk and any affected neighbors. Distant GPU buffers are disposed.
- Settings include a 2–9 chunk radius, adaptive resolution, field of view, clouds, animals, sensitivity, sound and the daylight cycle. Lower the radius first if memory is tight.

## Development

`npm test` runs the dependency-free Node tests for generation, meshing, movement, picking and save validation. See [TODO.md](TODO.md) and [CHANGELOG.md](CHANGELOG.md) for scope and known limitations.

The original multipart archives remain unchanged. The small runtime atlas and selected OGG samples were prepared from the supplied 1.12.2 resources. See tools/assets.py for optional regeneration instructions. The menu panorama is a rendering of the starter valley. The game engine, interface, terrain and saves are implemented in JavaScript. No Java installation is required.

Three.js r169 and Jersey 10 are bundled locally. Their licenses are in vendor/. Third-party resources remain the property of their respective owners. This is an independent personal project, unaffiliated with Mojang or Microsoft.
