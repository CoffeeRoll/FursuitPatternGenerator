const fs = require('fs')
const src = fs.readFileSync(process.argv[2], 'utf8').replace('export const meta', 'const meta')
const scenario = JSON.parse(process.argv[3] || '{}')
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
// runtime model: at most 2 agents at a time, FIFO
let running = 0, t = 0
const queue = []
const trace = []
const prompts = {}
function dur(label) { return /critique/.test(label) ? 22 : /report/.test(label) ? 5 : 25 }
const timers = []
function pump() {
  while (running < 2 && queue.length) {
    const job = queue.shift(); running++
    const end = t + dur(job.label)
    trace.push(`${String(t).padStart(4)} start ${job.label}`)
    timers.push({ end, job })
  }
}
function result(label, prompt) {
  if ((scenario.die || []).some((d) => label === d)) return null
  if (/critique/.test(label)) return { complete: /leg 2/.test(label) || /code/.test(label), notChecked: ['n'], summary: 's', defects: scenario.noDefects ? [] : [{ severity: 'major', area: 'lips', title: 'x', evidence: 'e', suggestedFix: 'f' }, { severity: 'blocker', area: 'nose', title: 'y', evidence: 'e', suggestedFix: 'f' }], keep: ['k'] }
  if (/^report/.test(label)) return { branch: 'b', commit: 'c' }
  const m = /leg (\d+)/.exec(label); const i = +m[1]
  const fin = /build:c/.test(label) ? i >= (scenario.cLegs || 4) : i >= 2
  return { did: ['d'], state: 's', remaining: fin ? [] : ['r'], finished: fin, commit: 'abc', report: fin && !scenario.noReport ? { branch: 'b', commit: 'c' } : undefined }
}
const agent = (prompt, opts) => new Promise((resolve) => { prompts[opts.label] = prompt; queue.push({ label: opts.label, prompt, resolve }); pump() })
const parallel = (thunks) => Promise.all(thunks.map((f) => f().catch(() => null)))
const log = (m) => trace.push(`     log   ${m}`)
const phase = () => {}
async function main() {
  const fn = new AsyncFunction('agent', 'parallel', 'log', 'phase', 'args', 'pipeline', 'budget', 'workflow', src)
  const p = fn(agent, parallel, log, phase, scenario.args, null, { total: null }, null)
  let done = false; let out
  p.then((r) => { done = true; out = r }, (e) => { done = true; out = 'ERR ' + e.stack })
  for (let guard = 0; guard < 100000 && !done; guard++) {
    await new Promise((r) => setImmediate(r))
    if (done) break
    if (!timers.length) { if (!queue.length) { await new Promise((r) => setImmediate(r)); if (!timers.length && !queue.length && !done) { await new Promise((r) => setTimeout(r, 5)); if (!timers.length && !done) { trace.push('STALL'); break } } } continue }
    timers.sort((a, b) => a.end - b.end)
    const { end, job } = timers.shift(); t = end; running--
    trace.push(`${String(t).padStart(4)} end   ${job.label}`)
    job.resolve(result(job.label, job.prompt)); 
    await new Promise((r) => setImmediate(r)); pump()
  }
  console.log(trace.join('\n'))
  if (typeof out === 'string') console.log(out)
  else console.log(JSON.stringify((out || []).map((r) => ({ key: r.key, stage: r.stage, build: r.build && { legs: r.build.legs, fin: r.build.finished, stopped: r.build.stopped }, refine: r.refine && { legs: r.refine.legs, fin: r.refine.finished, stopped: r.refine.stopped, at: r.refine.stoppedAt }, hasFinal: !!r.final }))))
  if (scenario.show) for (const l of scenario.show) { console.log('\n===== PROMPT ' + l + '\n' + (prompts[l] || '(none)')) }
  if (scenario.grep) for (const [l, re] of scenario.grep) { const mm = (prompts[l] || '').match(new RegExp(re, 'g')); console.log(`grep ${l} /${re}/ ->`, mm ? mm.slice(0, 3) : null) }
}
main()
