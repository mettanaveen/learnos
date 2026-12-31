// A second look at new questions (#108): one cheap call answers the multiple-choice questions without the key. Where its answer differs, the
// question is left out. It catches only some wrong questions, and now and then drops a good one, so it is off unless the learner switches it on.
const MAX_ASKED = 12
const MAX_TEXT = 3000

export interface BlindDeps {
  ask: (user: string) => Promise<any>
  keyOf: (keyId: string) => number | undefined
  drop: (keyId: string) => void
  fence: (text: string, tag: string) => string
}

export async function blindCheck(out: any, deps: BlindDeps): Promise<{ asked: number; dropped: number }> {
  const asked: { rung: any; item: any }[] = []
  const steps: unknown[] = []
  for (const rung of Array.isArray(out?.rungs) ? out.rungs : []) {
    // only what the second model can see as the learner does: a question that needs its figure is left alone
    const mine = (Array.isArray(rung?.items) ? rung.items : []).filter((i: any) => i?.type === 'mcq' && i.keyId && Array.isArray(i.options) && !i.figure).slice(0, MAX_ASKED - asked.length)
    if (!mine.length) continue
    steps.push({ explanation: String(rung.explanation ?? '').slice(0, MAX_TEXT), questions: mine.map((item: any, n: number) => ({ q: asked.length + n, prompt: item.prompt, options: item.options })) })
    asked.push(...mine.map((item: any) => ({ rung, item })))
  }
  if (!asked.length) return { asked: 0, dropped: 0 }
  const reply = await deps.ask('<<<QUESTIONS\n' + deps.fence(JSON.stringify({ steps }), 'QUESTIONS') + '\nQUESTIONS>>>')
  const flagged = new Set<number>()
  for (const a of Array.isArray(reply?.answers) ? reply.answers : []) {
    const at = asked[a?.q]
    if (!at || !Number.isInteger(a.pick) || a.pick < 0 || a.pick >= at.item.options.length) continue // "cannot tell" or nonsense keeps the question
    const key = deps.keyOf(at.item.keyId)
    if (key !== undefined && a.pick !== key) flagged.add(a.q)
  }
  if (flagged.size > asked.length / 2) return { asked: asked.length, dropped: 0 } // then the checker is the problem
  let dropped = 0
  for (const n of flagged) {
    const { rung, item } = asked[n]
    if (rung.items.length <= 1) continue // a step keeps at least one question
    rung.items = rung.items.filter((i: any) => i !== item)
    deps.drop(item.keyId)
    dropped++
    if (rung.items.length < 2) { rung.needsRetry = true; rung.retryNotes = ['Some questions had more than one fitting option or a wrong one marked. Write questions where exactly one option is right.'] }
  }
  return { asked: asked.length, dropped }
}
