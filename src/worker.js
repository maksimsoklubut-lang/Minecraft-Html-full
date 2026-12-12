import { runJob } from './jobs.js'

self.onmessage = ({ data }) => {
  const result = runJob(data)
  const buffers =
    result.type === 'gen'
      ? [result.data.buffer]
      : [...Object.values(result.solid), ...Object.values(result.water)].map((a) => a.buffer)
  self.postMessage(result, buffers)
}
