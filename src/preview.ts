import type { AnyRenderInput, AppIconLayoutSpec } from './render'
import type { WorkerRequest, WorkerResponse } from './preview.worker'

export type PreviewResult = {
  bytes: ArrayBuffer
  contentType: string
  spec?: AppIconLayoutSpec
}

type Job = {
  id: number
  key: string
  input: AnyRenderInput
  resolve: (result: PreviewResult) => void
  reject: (reason: Error) => void
  promise: Promise<PreviewResult>
}

let worker: Worker | undefined
let current: Job | undefined
let queued: Job | undefined
let last: { key: string; result: PreviewResult } | undefined
let nextId = 1
const bundleWaiters = new Map<number, { resolve: (r: { zip: ArrayBuffer; slug: string }) => void; reject: (e: Error) => void }>()

function dispose() {
  worker?.terminate()
  worker = undefined
  for (const waiter of bundleWaiters.values()) {
    waiter.reject(new Error('Local rendering failed. Check your connection and retry.'))
  }
  bundleWaiters.clear()
}

function ensureWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./preview.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      if (data.kind === 'bundle') {
        const waiter = bundleWaiters.get(data.id)
        if (!waiter) return
        bundleWaiters.delete(data.id)
        if (data.ok) waiter.resolve({ zip: data.zip, slug: data.slug })
        else {
          if (data.fatal || !data.error) dispose()
          waiter.reject(new Error(data.error || 'Could not build the icon bundle.'))
        }
        return
      }
      if (!current || current.id !== data.id) return
      if (data.ok) {
        const result: PreviewResult = { bytes: data.bytes, contentType: data.contentType, spec: data.spec }
        last = { key: current.key, result }
        current.resolve(result)
      } else {
        if (data.fatal || !data.error) dispose()
        current.reject(new Error(data.error || 'Local rendering failed. Check your connection and retry.'))
      }
      current = undefined
      if (queued) {
        const next = queued
        queued = undefined
        start(next)
      }
    }
    worker.onerror = () => {
      dispose()
      if (current) {
        current.reject(new Error('Local rendering failed. Check your connection and retry.'))
        current = undefined
      }
      if (queued) {
        const next = queued
        queued = undefined
        start(next)
      }
    }
    worker.onmessageerror = () => worker?.onerror?.(new ErrorEvent('messageerror'))
  }
  return worker
}

function start(job: Job) {
  current = job
  try {
    const message: WorkerRequest = { id: job.id, kind: 'render', input: job.input }
    ensureWorker().postMessage(message)
  } catch {
    dispose()
    current = undefined
    job.reject(new Error('Local rendering failed. Check your connection and retry.'))
  }
}

// One active render, one replaceable pending edit, one retained result.
export function previewAsset(input: AnyRenderInput): Promise<PreviewResult> {
  const key = JSON.stringify(input)
  if (queued?.key === key) return queued.promise
  queued?.reject(new DOMException('Superseded', 'AbortError'))
  queued = undefined
  if (last?.key === key) return Promise.resolve(last.result)
  if (current?.key === key) return current.promise
  const job: Job = { id: nextId++, key, input, ...Promise.withResolvers<PreviewResult>() }
  if (current) queued = job
  else start(job)
  return job.promise
}

export function buildIconBundle(title: string): Promise<{ zip: ArrayBuffer; slug: string }> {
  const id = nextId++
  return new Promise((resolve, reject) => {
    bundleWaiters.set(id, { resolve, reject })
    try {
      const message: WorkerRequest = { id, kind: 'bundle', title }
      ensureWorker().postMessage(message)
    } catch {
      bundleWaiters.delete(id)
      reject(new Error('Could not build the icon bundle.'))
    }
  })
}
