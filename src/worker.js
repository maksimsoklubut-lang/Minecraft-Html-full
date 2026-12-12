import { generate } from './terrain.js';
import { mesh,partitionDeep } from './mesh.js';

self.onmessage = ({ data: job }) => {
  const { type, key } = job;
  if (type === 'gen') {
    const data = generate(job.seed, job.cx, job.cz, job.flat);
    self.postMessage({ type, key, data }, [data.buffer]);
  } else if (type === 'mesh') {
    const { solid, water } = mesh(job.data, job.west, job.east, job.north, job.south);
    const buffers = [...Object.values(solid), ...Object.values(water)].map(a => a.buffer);
    self.postMessage({ type, key, solid, water, surfaceCount:partitionDeep(solid) }, buffers);
  }
};
