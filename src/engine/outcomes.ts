// Learning outcomes of a course description: covered when every concept that teaches it is understood in all its steps. Pure.
import type { Course, Evidence } from '../types.ts'
import type { DepthConfig } from './depth.ts'
import { shownOf } from './shown.ts'

export interface OutcomeRow { id: string; text: string; conceptIds: string[]; covered: boolean }
export function outcomeRows(course: Pick<Course, 'syllabus' | 'concepts' | 'depth' | 'intent'>, evidence: Evidence[], cfg: DepthConfig): OutcomeRow[] {
  const understood = (id: string) => shownOf(evidence, course, id, cfg).mark === 'full'
  return (course.syllabus?.outcomes ?? []).map((o) => {
    const ids = course.concepts.filter((c) => c.outcomes?.includes(o.id)).map((c) => c.id)
    const conceptIds = ids.length ? ids : o.conceptIds.filter((id) => course.concepts.some((c) => c.id === id))
    return { id: o.id, text: o.text, conceptIds, covered: conceptIds.length > 0 && conceptIds.every(understood) }
  })
}
