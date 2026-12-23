// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach} from 'vitest'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import type { Course, Evidence, Item } from '../types.ts'
import ExamCheck from './ExamCheck.tsx'
import {freshTransfer,examSummary} from '../engine/examEvidence.ts'
import {evaluateExercise} from '../engine/practiceExercises.ts'
import {skillEvidence,methodHistory} from '../engine/skillEvidence.ts'
import {polynomialEqual} from '../engine/polynomial.ts'
import {supports} from '../engine/cites.ts'
import {convert} from '../engine/units.ts'
import {getConcept,gradeItem} from '../api.ts'
vi.mock('../api.ts',()=>({getConcept:vi.fn(),gradeItem:vi.fn()}))
const saved=vi.hoisted(()=>({marks:[] as unknown[]}))
vi.mock('../db.ts',()=>({getPack:async()=>null,getExam:async()=>saved.marks,addExam:async(_:string,m:unknown[])=>(saved.marks=[...saved.marks,...m])}))
afterEach(()=>{cleanup();localStorage.clear();vi.clearAllMocks()})

describe('subject reference checks',()=>{
  it('Power Electronics · verifies ideal buck samples and rejects a wrong direction',()=>{
    const r=evaluateExercise(0,'v*d')
    expect(r.rows.every(x=>x.pass)).toBe(true)
    expect(r.dimensions).toBe('ok')
    expect(evaluateExercise(0,'v/d').rows.some(x=>!x.pass)).toBe(true)
  })
  it('Railway operations · distinguishes departures from intervals',()=>{
    expect(evaluateExercise(1,'(n-1)*h').rows.every(x=>x.pass)).toBe(true)
    expect(evaluateExercise(1,'n*h').rows[1].pass).toBe(false)
  })
  it('Mathematics · checks identities and declines unsupported divisions',()=>{
    expect(polynomialEqual('(x+1)^2','x*x+2*x+1',['x'])).toBe(true)
    expect(polynomialEqual('1000*x','1001*x',['x'])).toBe(false)
    expect(polynomialEqual('x/x','1',['x'])).toBeNull()
  })
  it('School physics · accepts equivalent speed units',()=>{
    expect(convert(36,'km/h','m/s')).toBeCloseTo(10)
    expect(convert(36,'km','s')).toBeNull()
  })
  it('Programming · runs boundary cases and rejects executable statements',()=>{
    expect(evaluateExercise(2,'2*x+3').rows.every(x=>x.pass)).toBe(true)
    expect(evaluateExercise(2,'globalThis.alert(1)').rows[0].actual).toBeNull()
  })
  it('Economics · rejects inverted claims',()=>{
    expect(supports('Higher prices increase demand.','Higher prices reduce demand.')).toBe(false)
  })
})
const events:Evidence[] = [0,1,2].map(i=>({at:100+i*86400000,itemId:'q'+i,session:'s'+i,conceptId:'a',kind:'transfer',rung:1,hintsUsed:i===1?1:0,correct:i!==0}))
const item={kind:'transfer',type:'mcq',options:['5','8'],prompt:'A new example?',keyId:'sealed'} as Item
it('keeps assistance, retries, delayed attempts and method results distinct',()=>{
  expect(skillEvidence([...events,events[2]])[0]).toMatchObject({tries:3,independent:1,misses:1})
  expect(methodHistory([{at:0,method:'analogy',rung:1}],events)).toEqual(['analogy 1/3 unassisted'])
})
it('keeps untested topics out of calibration and separates delays',()=>{
  const counts=examSummary([{ok:true},{prior:0.8,ok:false},{prior:0.9,ok:true,delayed:true}])
  expect(counts).toMatchObject([{count:2,correct:1,delayed:1,retained:1}])
})
it('excludes repeated and unsealed tasks',()=>{
  expect(freshTransfer([item],[' A NEW EXAMPLE? '])).toBeUndefined()
  expect(freshTransfer([{...item,keyId:undefined}],[])).toBeUndefined()
})
it('keeps assessment isolated and grades only after submission',async()=>{
  vi.mocked(getConcept).mockResolvedValue({rungs:[{rung:0,items:[item]}]} as any)
  vi.mocked(gradeItem).mockResolvedValue({ok:true,feedback:'',afterwards:''})
  const course={id:'a',title:'Test',concepts:[{id:'q',title:'Speed'}]} as Course
  const { unmount } = render(<ExamCheck course={course} evidence={[]}/>)
  expect(screen.getByText(/Finish a step in a topic first/)).toBeTruthy() // nothing started: nothing to test
  unmount()
  render(<ExamCheck course={course} evidence={[{conceptId:'q',rung:0,at:Date.now()} as Evidence]}/>)
  fireEvent.click(screen.getByLabelText('Speed'))
  fireEvent.click(screen.getByText('Generate exam'))
  fireEvent.click(await screen.findByLabelText('5'))
  expect(gradeItem).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Submit all answers'))
  expect(await screen.findByText('1 of 1 correct')).toBeTruthy()
  expect(saved.marks).toHaveLength(1)
  expect(JSON.stringify(saved.marks)).not.toContain('sealed')
})
