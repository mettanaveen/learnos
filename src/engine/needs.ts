// What a topic starts from, for reading. A topic can name one that a new plan dropped, or that another device has not sent yet: the stored name stays,
// because every device must keep the same one, and the topic just before stands in for it. The lock reads it the same way (unmetPrereqs).
export function withNeeds<T extends { id: string; prereqs: string[] }>(concepts: T[]): T[] {
  const there = new Set(concepts.map((k) => k.id))
  return concepts.map((k, i) => {
    const own = k.prereqs.filter((p) => there.has(p))
    return own.length === k.prereqs.length ? k : { ...k, prereqs: own.length || !i ? own : [concepts[i - 1].id] }
  })
}
