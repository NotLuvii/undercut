import { findCalls, judge, par, type Played } from './debrief'
self.onmessage = (e: MessageEvent<Played>) => {
  const p = e.data, calls = findCalls(p)
  postMessage({ kind: 'par', par: par(p), count: calls.length })
  calls.forEach((c, i) => postMessage({ kind: 'call', index: i, call: judge(p, c) }))
  postMessage({ kind: 'done' })
}
