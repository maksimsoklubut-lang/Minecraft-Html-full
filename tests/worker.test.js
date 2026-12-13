import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { Scene } from '../vendor/three.js'
import { World } from '../src/world.js'
import { runJob } from '../src/jobs.js'

class FakeWorker {
  postMessage(job) {
    queueMicrotask(() => this.onmessage({ data: runJob(job) }))
  }
  terminate() {
    this.terminated = true
  }
}

function createWorld(t, Worker) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Worker')
  globalThis.Worker = Worker
  const world = new World(
    new Scene(),
    null,
    {
      seed: 12345,
      flat: true,
      edits: { '0,0': { [80 * 256]: 9 } }
    },
    assert.fail
  )
  t.after(() => {
    world.dispose()
    if (previous) Object.defineProperty(globalThis, 'Worker', previous)
    else delete globalThis.Worker
  })
  world.move(0, 0, 0)
  return world
}

async function until(satisfied) {
  for (let i = 0; i < 200; i++) {
    if (satisfied()) return
    await wait(5)
  }
  assert.fail('Chunk queue did not converge')
}

class BlockedWorker {
  constructor() {
    throw new Error('module workers blocked')
  }
}
class MessageDenied extends FakeWorker {
  postMessage() {
    throw new Error('postMessage blocked')
  }
}
class AsyncFailure extends FakeWorker {
  postMessage() {
    queueMicrotask(() => this.onerror({ preventDefault() {} }))
  }
}

for (const Worker of [undefined, BlockedWorker, MessageDenied, AsyncFailure]) {
  test('local fallback builds edited chunks with ' + (Worker?.name || 'missing Worker'), async (t) => {
    const world = createWorld(t, Worker)
    assert.equal(world.progress(), 0)
    await until(() => world.progress() === 1)
    assert.equal(world.local, true)
    assert.equal(world.workers.length, 0)
    assert.ok(world.scene.children.length)
    assert.equal(world.get(0, 80, 0), 9)
  })
}

test('watchdog releases stalled jobs and ignores late replies', async (t) => {
  const timers = []
  const schedule = globalThis.setTimeout
  t.mock.method(globalThis, 'setTimeout', (callback, ms) => {
    if (ms === 5000) return timers.push(callback)
    return schedule(callback, ms)
  })
  class Stalled extends FakeWorker {
    postMessage() {}
  }
  const world = createWorld(t, Stalled)
  const workers = world.workers.slice()
  assert.equal(world.local, false)
  assert.ok(timers.length)
  timers[0]()
  assert.ok(workers.every((w) => w.terminated))
  await until(() => world.progress() === 1)
  workers[0].onmessage({ data: { key: '0,0', type: 'gen', data: new Uint8Array(65536) } })
  assert.equal(world.get(0, 80, 0), 9)
})

test('fallback preserves pending remesh of a ready chunk', async (t) => {
  const world = createWorld(t, FakeWorker)
  await until(() => world.progress() === 1)
  assert.equal(world.local, false)
  const first = world.scene.children[0]
  for (const w of world.workers) w.postMessage = () => queueMicrotask(() => w.onmessageerror())
  world.set(3, 81, 3, 7)
  await until(() => world.scene.children[0] !== first)
  assert.equal(world.local, true)
  assert.equal(world.get(3, 81, 3), 7)
  assert.equal(world.dirty.size, 0)
})

test('one growth tick sends a single up-to-date mesh job even for a row at a chunk edge', async (t) => {
  const jobs = []
  class TrackingWorker extends FakeWorker {
    postMessage(job) {
      if (job.type === 'mesh') {
        const row = 65 * 256 + 16
        jobs.push({ key: job.key, plants: Array.from(job.data.slice(row, row + 4)) })
      }
      super.postMessage(job)
    }
  }
  const world = createWorld(t, TrackingWorker)
  await until(() => world.progress() === 1)
  const first = world.scene.children[0]
  for (let x = 0; x < 4; x++) world.set(x, 65, 1, 81)
  await until(() => !world.scene.children.includes(first))
  jobs.length = 0
  for (let x = 0; x < 4; x++) world.set(x, 65, 1, 82)
  assert.equal(world.get(0, 65, 1), 82)
  assert.equal(world.record.edits['0,0'][65 * 256 + 19], 82)
  await until(() => jobs.length > 0)
  assert.deepEqual(jobs, [{ key: '0,0', plants: [82, 82, 82, 82] }])

  jobs.length = 0
  world.set(0, 65, 1, 3)
  await until(() => jobs.length > 0)
  assert.deepEqual(jobs.map((job) => job.key).sort(), ['-1,0', '0,0'])
})

test('disposing a world cancels queued fallback work', async (t) => {
  const world = createWorld(t, BlockedWorker)
  world.dispose()
  await wait(20)
  assert.equal(world.get(0, 80, 0), -1)
  assert.equal(world.scene.children.length, 0)
})
