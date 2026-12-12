import { inspect } from './check.js'

self.onmessage = ({ data }) => {
  try {
    const report = inspect(data.name, new Uint8Array(data.buffer))
    self.postMessage(report)
  } catch {
    self.postMessage({ code: 'failed' })
  }
}
