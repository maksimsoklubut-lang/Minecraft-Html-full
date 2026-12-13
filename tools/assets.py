"""Rebuild the small runtime asset set from local resource archives.

Open each .7z.001 volume with 7-Zip, keeping all numbered parts together.
Extract the two ZIP files inside, then use Python 3 and Pillow:

    python tools/assets.py /path/to/source_files.zip /path/to/sounds.zip

Only selected PNG and Vorbis entries are read. Runtime clients use the output
directly and do not need Python, 7-Zip or access to the large archives.
"""
import io
import json
import sys
import zipfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets'
TINTS = {
    'grass_top': (134, 194, 70),
    'grass_side_overlay': (122, 185, 66),
    'tallgrass': (132, 194, 61),
    'leaves_birch': (133, 186, 58),
    'leaves_oak': (83, 163, 57),
    'leaves_spruce': (45, 122, 89),
}
SOUNDS = {
    'click': 'random/click',
    'pickup': 'random/pop',
    'eat': 'random/eat1',
    'till': 'item/hoe/till1',
    'hurt': 'damage/hit1',
    'splash': 'liquid/splash',
    'rain': 'ambient/weather/rain1',
    'swim': 'liquid/swim1',
    'glass': 'random/glass1',
}


def texture(source, folder, name, frame=0):
    data = source.read(folder + name + '.png')
    tile = Image.open(io.BytesIO(data)).convert('RGBA').crop((0, frame*16, 16, (frame+1)*16))
    if name in TINTS:
        # Match the luminance of the grayscale source around its midtone.
        color = TINTS[name]
        bands = [tile.getchannel(0).point(lambda v: v * c / 145) for c in color]
        tile = Image.merge('RGBA', (*bands, tile.getchannel('A')))
    if name == 'grass_side':
        tile.alpha_composite(texture(source, folder, 'grass_side_overlay'))
    if name.startswith('leaves_'):
        # Closed foliage permits culling all internal faces in a canopy.
        base = tuple(round(v * 0.52) for v in TINTS[name])
        tile = Image.alpha_composite(Image.new('RGBA', tile.size, base), tile)
    if name.startswith('cactus_'):
        tile = Image.alpha_composite(Image.new('RGBA', tile.size, '#287326'), tile)
    if name == 'water_still':
        # The renderer controls transparency independently.
        red, green, blue, _ = tile.split()
        tile = Image.merge('RGB', (red, green.point(lambda v: v + 94),
                                  blue.point(lambda v: v - 18))).convert('RGBA')
    return tile


def chest_faces(source, textures):
    """Map the chest entity's lid, body and clasp UVs to cube faces."""
    data = source.read(textures + 'entity/chest/normal.png')
    skin = Image.open(io.BytesIO(data)).convert('RGBA')
    front = Image.new('RGBA', (14, 14))
    front.paste(skin.crop((14, 14, 28, 19)), (0, 0))
    # The lid and base share the dark horizontal seam at row four.
    front.paste(skin.crop((14, 33, 28, 43)), (0, 4))
    front.paste(skin.crop((1, 1, 3, 5)), (6, 2))
    faces = {
        'chest_front': front,
        'chest_top': skin.crop((14, 0, 28, 14)),
        'chest_bottom': skin.crop((28, 19, 42, 33)),
    }
    return {name: face.resize((16, 16), Image.Resampling.NEAREST)
            for name, face in faces.items()}


def make_atlas(source, tiles, items, states):
    folder = next(p for p in source.namelist() if p.endswith('/textures/blocks/stone.png'))
    folder = folder.removesuffix('stone.png')
    textures = folder.removesuffix('blocks/')
    chest = chest_faces(source, textures)
    atlas = Image.new('RGBA', (256, 256))
    assert len(tiles) == 64
    occupied = set()

    def place(index, tile):
        if not 0 <= index < 256 or index in occupied:
            raise ValueError(f'Invalid or duplicate atlas tile {index}')
        occupied.add(index)
        atlas.paste(tile, (index % 16 * 16, index // 16 * 16))

    for block, (_, _, *faces) in enumerate(tiles):
        for face, filename in enumerate(faces):
            if filename:
                index = block + face * 64
                # Skip the two rows occupied by items and internal states.
                if index >= 160:
                    index += 32
                tile = chest[filename] if filename in chest else texture(source, folder, filename)
                place(index, tile)
    for _, index, _, filename in items:
        place(index, texture(source, textures + 'items/', filename))
    for _, index, _, _, *faces in states:
        # A state adds exactly one new texture and can reuse existing faces.
        filename, = (face for face in faces if isinstance(face, str))
        place(index, texture(source, folder, filename))
    # Reserve the last two rows for water, in the order used by the shader.
    for frame in range(32):
        place(224 + frame, texture(source, folder, 'water_still', frame))
    atlas.save(ASSETS / 'atlas.png', optimize=True)


def make_sounds(source, tiles):
    folder = ASSETS / 'audio'
    folder.mkdir(exist_ok=True)
    sounds = SOUNDS.copy()
    for family in sorted({tile[1] for tile in tiles} - {'glass', 'water'}):
        for action in ('dig', 'step'):
            # These cloth and snow recordings are identical between actions.
            if family in ('cloth', 'snow') and action == 'step':
                continue
            sounds[f'{action}-{family}'] = f'{action}/{family}1'
    for name, path in sounds.items():
        data = source.read(path + '.ogg')
        assert data.startswith(b'OggS')
        (folder / (name + '.ogg')).write_bytes(data)


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    text = (ROOT / 'src/blocks.js').read_text(encoding='utf-8')
    tiles, _ = json.JSONDecoder().raw_decode(text.split('const tiles = ')[1])
    items, _ = json.JSONDecoder().raw_decode(text.split('const items = ')[1])
    states, _ = json.JSONDecoder().raw_decode(text.split('const states = ')[1])
    ASSETS.mkdir(exist_ok=True)
    with zipfile.ZipFile(sys.argv[1]) as source:
        make_atlas(source, tiles, items, states)
    with zipfile.ZipFile(sys.argv[2]) as source:
        make_sounds(source, tiles)
