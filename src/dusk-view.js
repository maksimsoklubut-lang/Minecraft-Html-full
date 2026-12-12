import * as T from '../vendor/three.js'
import { duskShape } from './dusk-shape.js'

import { MAX_MOBS } from './night.js'
const colors = new Map()

export class DuskView {
  constructor(scene) {
    const geometry = new T.BoxGeometry()
    const normal = geometry.getAttribute('normal')
    const shade = new T.BufferAttribute(new Float32Array(normal.count * 3), 3)
    for (let i = 0; i < normal.count; i++) {
      // Retain a bright front on the mask even in the middle of the night.
      const light = 0.65 + 0.35 * normal.getY(i) + 0.29 * normal.getZ(i) + 0.09 * normal.getX(i)
      shade.setXYZ(i, light, light, light)
    }
    geometry.setAttribute('color', shade)
    const material = new T.MeshBasicMaterial({ vertexColors: true })
    const mesh = (this.mesh = new T.InstancedMesh(geometry, material, MAX_MOBS * 26))
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.setColorAt(0, new T.Color())
    mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.visible = false
    mesh.count = 0
    scene.add(mesh)

    const part = new T.Matrix4()
    this.pose = new T.Matrix4()
    this.box = (color, x, y, z, w, h, d) => {
      part.makeScale(w, h, d).setPosition(x, y, z).premultiply(this.pose)
      if (!colors.has(color)) colors.set(color, new T.Color(color))
      mesh.setMatrixAt(mesh.count, part)
      mesh.setColorAt(mesh.count++, colors.get(color))
    }
  }

  update(mobs, clock) {
    const mesh = this.mesh
    mesh.count = 0
    mesh.visible = mobs.length > 0
    if (!mesh.visible) return
    for (let i = 0; i < Math.min(MAX_MOBS, mobs.length); i++) {
      const mob = mobs[i]
      this.pose.makeRotationY(mob.yaw).setPosition(mob.x, mob.y, mob.z)
      duskShape(mob, clock, this.box)
    }
    for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, mesh.count * attr.itemSize)
      attr.needsUpdate = true
    }
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
