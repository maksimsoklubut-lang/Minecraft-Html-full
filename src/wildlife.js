import * as T from '../vendor/three.js'
import { surface } from './terrain.js'

// Each meadow cell has its own repeatable pair of feeding spots. Only keep
// cells around the camera. Never mutate the terrain or add data to the save.
const CELL = 18,
  RANGE = 24
const coats = [0xffe7be, 0xf6f1ea, 0xcd9158, 0xbaac9e]
const wings = [0xff9533, 0xffe554, 0x55caff]
const dark = 0x282133,
  cream = 0xfff9ec
const clamp = (x) => Math.max(0, Math.min(1, x))
const colors = new Map()
const matrix = new T.Matrix4(),
  parent = new T.Matrix4()
const position = new T.Vector3(),
  rotation = new T.Quaternion(),
  scale = new T.Vector3()
const angles = new T.Euler()

function box(mesh, color, x, y, z, w, h, d, tilt = 0, roll = 0) {
  position.set(x, y, z)
  rotation.setFromEuler(angles.set(tilt, 0, roll))
  matrix.compose(position, rotation, scale.set(w, h, d)).premultiply(parent)
  if (!colors.has(color)) colors.set(color, new T.Color(color))
  mesh.setMatrixAt(mesh.count, matrix)
  mesh.setColorAt(mesh.count++, colors.get(color))
}

function pose(x, y, z, yaw, size) {
  rotation.setFromAxisAngle(position.set(0, 1, 0), yaw)
  parent.compose(position.set(x, y, z), rotation, scale.setScalar(size))
}

function rabbit(mesh, animal, time, size) {
  const { x, y, z, coat, dx, dz } = animal
  // Pause between hops, turn just before takeoff, tuck paws in flight.
  const leg = (time * 0.38) % 2
  const returning = leg >= 1
  const phase = leg % 1
  const t = clamp(phase * 5)
  const lift = 4 * t * (1 - t)
  const yaw = Math.atan2(dx, dz) + Math.PI * ((returning ? 1 : 0) + clamp((phase - 0.84) / 0.16))
  const travel = returning ? 1 - t : t
  pose(x + dx * travel, y + lift * 0.32, z + dz * travel, yaw, size)
  const sniff = 0.018 * Math.sin(time * 5)
  box(mesh, coat, 0, 0.24, -0.05, 0.41, 0.32, 0.49, -lift * 0.18)
  box(mesh, cream, 0, 0.23, -0.33, 0.16, 0.17, 0.15)
  box(mesh, coat, 0, 0.39 + sniff, 0.21, 0.38, 0.32, 0.31)
  box(mesh, cream, 0, 0.31 + sniff, 0.37, 0.21, 0.12, 0.08)
  box(mesh, 0xfc978d, 0, 0.357 + sniff, 0.413, 0.068, 0.054, 0.03)
  for (const s of [-1, 1]) {
    box(mesh, coat, s * 0.154, 0.16, -0.16, 0.154, 0.25, 0.24)
    box(mesh, cream, s * 0.15, 0.055, -0.075, 0.14, 0.11, 0.25, lift * 0.5)
    box(mesh, cream, s * 0.11, 0.09, 0.18, 0.1, 0.18, 0.115, -lift * 0.45)
    box(mesh, dark, s * 0.158, 0.427 + sniff, 0.349, 0.081, 0.088, 0.05)
    box(mesh, 0xffffff, s * 0.146, 0.449 + sniff, 0.377, 0.027, 0.027, 0.009)
    const lean = -s * (0.14 + 0.09 * Math.sin(time * 3 + s))
    box(mesh, coat, s * 0.117, 0.663 + sniff, 0.151, 0.117, 0.336, 0.11, -lift * 0.39, lean)
    box(mesh, 0xf2978c, s * 0.117, 0.662 + sniff, 0.206, 0.063, 0.234, 0.02, -lift * 0.39, lean)
  }
}

function butterfly(mesh, animal, time, size) {
  const { x, y, z, coat, dx, dz } = animal
  const u = time * 1.6
  const travel = 0.5 + 0.58 * Math.sin(u),
    drift = 0.24 * Math.sin(u * 2)
  const yaw = Math.atan2(dx, dz) + Math.atan2(0.48 * Math.cos(u * 2), 0.58 * Math.cos(u))
  pose(
    x + dx * travel + dz * drift,
    y + 1.07 + 0.24 * Math.cos(u * 2.6),
    z + dz * travel - dx * drift,
    yaw,
    size
  )
  box(mesh, dark, 0, 0, 0, 0.043, 0.045, 0.18)
  const flap = 0.47 + 0.75 * Math.sin(time * 29)
  for (const s of [-1, 1]) {
    const a = Math.cos(flap) * s,
      b = Math.sin(flap)
    box(mesh, coat, a * 0.102, b * 0.102, 0.036, 0.197, 0.025, 0.13, 0, s * flap)
    box(mesh, coat, a * 0.074, b * 0.074, -0.068, 0.14, 0.025, 0.08, 0, s * flap)
    box(mesh, dark, a * 0.197, b * 0.197, 0.036, 0.027, 0.028, 0.13, 0, s * flap)
    box(mesh, cream, a * 0.16, b * 0.16 + 0.016, 0.065, 0.028, 0.016, 0.037, 0, s * flap)
  }
}

export class Wildlife {
  constructor(scene, seed, flat) {
    this.seed = seed
    this.flat = flat
    this.time = 0
    this.spots = []
    const geometry = new T.BoxGeometry()
    const normal = geometry.getAttribute('normal')
    const shade = new T.BufferAttribute(new Float32Array(normal.count * 3), 3)
    for (let i = 0; i < normal.count; i++) {
      const light = 0.74 + 0.26 * normal.getY(i) + 0.08 * normal.getZ(i)
      shade.setXYZ(i, light, light, light)
    }
    geometry.setAttribute('color', shade)
    // 5x5 cells, up to 2 rabbits (19 boxes each) and a butterfly (9 boxes).
    this.mesh = new T.InstancedMesh(geometry, new T.MeshBasicMaterial({ vertexColors: true }), 25 * 47)
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.mesh.setColorAt(0, new T.Color())
    this.mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    scene.add(this.mesh)
  }

  populate(cx, cz) {
    this.cx = cx
    this.cz = cz
    this.spots.length = 0
    for (let i = cx - 2; i <= cx + 2; i++)
      for (let j = cz - 2; j <= cz + 2; j++) {
        let state = this.seed ^ Math.imul(i, 73856093) ^ Math.imul(j, 19349663)
        const random = () => ((state = Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
        const origin = i === 0 && j === 0
        const x = origin ? -4 : i * CELL + Math.floor(random() * 10) - 5
        const z = origin ? -3 : j * CELL + Math.floor(random() * 10) - 5
        const count = random() < 0.32 && !origin ? 2 : 1
        for (let k = 0; k <= count; k++) {
          const insect = k === count
          const a = x + (insect ? (origin ? 7 : 3) : k * 2)
          const b = z + (insect ? 0 : k * 2)
          const y = surface(this.seed, a, b, this.flat)
          // Require two adjacent level blocks so the path never clips a bank.
          const first = origin ? 2 : Math.floor(random() * 4)
          for (let l = 0; l < 4; l++) {
            const dir = (first + l) % 4
            const dx = [1, 0, -1, 0][dir],
              dz = [0, 1, 0, -1][dir]
            if (surface(this.seed, a + dx, b + dz, this.flat) !== y) continue
            const palette = insect ? wings : coats
            this.spots.push({
              x: a + 0.5,
              y: y + 1,
              z: b + 0.5,
              dx,
              dz,
              insect,
              offset: random() * 25,
              coat: palette[Math.floor(random() * palette.length)]
            })
            break
          }
        }
      }
  }

  update(dt, player, get, daylight) {
    const mesh = this.mesh
    this.time += dt
    const cx = Math.round(player.x / CELL),
      cz = Math.round(player.z / CELL)
    if (cx !== this.cx || cz !== this.cz) this.populate(cx, cz)
    mesh.count = 0
    mesh.material.color.setScalar(0.14 + 0.86 * daylight)
    for (const spot of this.spots) {
      const { x, y, z, dx, dz, insect, offset } = spot
      const distance = Math.hypot(player.x - x, player.z - z, player.y - y)
      if (distance >= RANGE) continue
      const size = clamp((RANGE - distance) / 5) * (insect ? clamp((daylight - 0.2) * 3) : 1)
      if (!size) continue
      // Check edited blocks and loaded chunks at both ends of the path.
      let clear = true
      for (let t = 0; t <= 1; t++) {
        const a = x - 0.5 + dx * t,
          b = z - 0.5 + dz * t
        if (get(a, y - 1, b) !== 1) {
          clear = false
          break
        }
        const id = get(a, y, b)
        if ((id !== 0 && !(insect && id >= 23 && id <= 25)) || (insect && get(a, y + 1, b) !== 0)) {
          clear = false
          break
        }
      }
      if (clear) (insect ? butterfly : rabbit)(mesh, spot, this.time + offset, size)
    }
    for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
      attribute.clearUpdateRanges()
      if (mesh.count) {
        attribute.addUpdateRange(0, mesh.count * attribute.itemSize)
        attribute.needsUpdate = true
      }
    }
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
