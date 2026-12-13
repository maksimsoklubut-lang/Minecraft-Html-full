import { RENDER_LIMIT as LIMIT } from './loot.js'
import * as T from '../vendor/three.js'
import { blocks, isPlant } from './blocks.js'

// Each pickup uses one instance. A lost pack also has a gold marker.
const CUBE = 0,
  SPRITE = 1,
  PACK = 2,
  MARKER = 3

// Share the cube and atlas between all shapes. Collapsing the cube along
// its Z axis leaves one front-facing quad for sprites and the pack marker.
const vertexShader = `
  #include <fog_pars_vertex>
  attribute vec4 origin;
  attribute vec4 tiles;
  uniform float clock;
  varying vec2 faceUV;
  varying float tile;
  varying float shade;
  void main() {
    float kind = tiles.w;
    float phase = origin.w;
    float bob = 0.05 * sin(clock * 2.8 + phase);
    vec3 base = origin.xyz + vec3(0., bob, 0.);
    vec4 mvPosition;
    faceUV = uv;
    tile = tiles.x;
    shade = 1.;
    if (kind == 1. || kind == 3.) {
      // These face the camera even when looking straight down at an item.
      bool marker = kind == 3.;
      base.y += marker ? 1.12 : 0.36;
      mvPosition = modelViewMatrix * vec4(base, 1.);
      if (marker) {
        mvPosition.xy += position.xy * vec2(0.46, 0.32);
        tile = -1.;
      } else {
        float turn = 0.77 * sin(clock * 2. + phase);
        mvPosition.xyz += vec3(cos(turn) * position.x, position.y, sin(turn) * position.x) * 0.46;
      }
    } else {
      bool pack = kind == 2.;
      float size = pack ? 0.60 : 0.37;
      float angle = clock * (pack ? 0.6 : 1.8) + phase;
      float c = cos(angle), s = sin(angle);
      mat2 spin = mat2(c, -s, s, c);
      vec3 offset = position * size;
      offset.xz = spin * offset.xz;
      offset.y += 0.13 + size * 0.5;
      mvPosition = modelViewMatrix * vec4(base + offset, 1.);
      if (normal.y > 0.) tile = tiles.y;
      if (normal.y < 0.) tile = tiles.z;
      shade = 0.79 + normal.y * 0.21 + dot(spin * normal.xz, vec2(-0.2, 0.15));
    }
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`

const fragmentShader = `
  #include <fog_pars_fragment>
  uniform sampler2D atlas;
  uniform float brightness;
  varying vec2 faceUV;
  varying float tile;
  varying float shade;
  void main() {
    if (tile < 0.) {
      // A stepped chevron with a dark rim and a bright upper edge.
      float x = abs(floor(faceUV.x * 13.) - 6.);
      float y = floor(faceUV.y * 9.) - floor(x * 0.75);
      if (y < 0. || y > 4.) discard;
      vec3 gold = y > 2. ? vec3(1., 0.96, 0.53) : vec3(1., 0.53, 0.018);
      if (x == 6. || y == 0. || y == 4.) gold = vec3(0.045, 0.017, 0.006);
      gl_FragColor = vec4(gold, 1.);
    } else {
      vec2 cell = vec2(mod(tile, 16.), 15. - floor(tile / 16.));
      vec4 texel = texture2D(atlas, (cell + clamp(faceUV, 0.001, 0.999)) / 16.);
      if (texel.a < 0.4) discard;
      gl_FragColor = vec4(texel.rgb * shade * brightness, 1.);
    }
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`

export class LootView {
  constructor(scene, atlas) {
    const geometry = new T.InstancedBufferGeometry().copy(new T.BoxGeometry())
    geometry.clearGroups()
    geometry.instanceCount = 0
    for (const name of ['origin', 'tiles']) {
      const attr = new T.InstancedBufferAttribute(new Float32Array(LIMIT * 2 * 4), 4)
      geometry.setAttribute(name, attr.setUsage(T.DynamicDrawUsage))
    }
    const material = new T.ShaderMaterial({
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        atlas: { value: atlas },
        clock: { value: 0 },
        brightness: { value: 1 }
      },
      vertexShader,
      fragmentShader,
      fog: true
    })
    this.mesh = new T.Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    scene.add(this.mesh)
  }

  update(loot, clock, camera, daylight) {
    const { mesh } = this
    const { geometry, material } = mesh
    geometry.instanceCount = 0
    mesh.visible = loot.length > 0
    if (!mesh.visible) return
    // Keep the floats sent to the GPU small even far from spawn.
    mesh.position.copy(camera.position)
    material.uniforms.clock.value = clock
    material.uniforms.brightness.value = 0.64 + 0.36 * daylight
    const { origin, tiles } = geometry.attributes
    for (let i = 0; i < Math.min(loot.length, LIMIT); i++) {
      const { x, y, z, id, items } = loot[i]
      const block = blocks[items ? 63 : id]
      const kind = items ? PACK : block.item || isPlant(id) ? SPRITE : CUBE
      const j = geometry.instanceCount++
      const phase = (2.7 * x + 1.83 * z) % (2 * Math.PI)
      origin.setXYZW(j, x - mesh.position.x, y - mesh.position.y, z - mesh.position.z, phase)
      tiles.setXYZW(j, block.side, block.top, block.bottom, kind)
      if (items) {
        origin.copyAt(j + 1, origin, j)
        tiles.setXYZW(j + 1, 0, 0, 0, MARKER)
        geometry.instanceCount++
      }
    }
    for (const attr of [origin, tiles]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, geometry.instanceCount * 4)
      attr.needsUpdate = true
    }
  }
}
