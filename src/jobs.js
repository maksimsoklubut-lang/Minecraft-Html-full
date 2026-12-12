import { generate } from './terrain.js'
import { mesh, partitionDeep } from './mesh.js'

// Keep the fallback and module workers on the exact same world format.
export function runJob(job) {
  const { type, key } = job
  if (type === 'gen') {
    const data = generate(job.seed, job.cx, job.cz, job.flat)
    return { type, key, data }
  }
  const { solid, water } = mesh(job.data, job.west, job.east, job.north, job.south)
  return { type, key, solid, water, surfaceCount: partitionDeep(solid) }
}
