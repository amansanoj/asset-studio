import type { RenderInput } from './render'

type Job = {
  key: string
  input: RenderInput
  resolve: (png: ArrayBuffer) => void
  reject: (reason: Error) => void
  promise: Promise<ArrayBuffer>
}
let worker: Worker | undefined
let current: Job | undefined
let queued: Job | undefined
let last: { key: string; png: ArrayBuffer } | undefined

function dispose() {
  worker?.terminate()
  worker = undefined
}

function complete(png: ArrayBuffer | null) {
  if (!current) return
  if (png) {
    last = { key: current.key, png }
    current.resolve(png)
  } else {
    dispose()
    current.reject(new Error('Local rendering failed. Check your connection and retry.'))
  }
  current = undefined
  if (queued) {
    const next = queued
    queued = undefined
    start(next)
  }
}

function start(job: Job) {
  current = job
  try {
    if (!worker) {
      worker = new Worker(new URL('./preview.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event) => complete(event.data)
      worker.onerror = () => complete(null)
      worker.onmessageerror = () => complete(null)
    }
    worker.postMessage(job.input)
  } catch {
    complete(null)
  }
}

// One active render, one replaceable pending edit, one retained PNG.
export function preview(input: RenderInput): Promise<ArrayBuffer> {
  const key = JSON.stringify(input)
  if (queued?.key === key) return queued.promise
  queued?.reject(new DOMException('Superseded', 'AbortError'))
  queued = undefined
  if (last?.key === key) return Promise.resolve(last.png)
  if (current?.key === key) return current.promise
  const job = { key, input, ...Promise.withResolvers<ArrayBuffer>() }
  if (current) queued = job
  else start(job)
  return job.promise
}
