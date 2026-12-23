import { evalWith } from './calc.ts'
import { checkUnits } from './units.ts'

export const exercises: {title:string; task:string; tests:[Record<string,number>,number][]; units:Record<string,string>; result:string}[] = [
  { title:'Ideal buck converter', task:'Return average output voltage for input v in volts and duty ratio d. Assume steady state, continuous inductor current and ideal components.', tests:[[{v:24,d:0.5},12],[{v:48,d:0.25},12],[{v:12,d:0.8},9.6]], units:{v:'V',d:''}, result:'V' },
  { title:'Train intervals', task:'Return elapsed seconds from first to last departure for n trains equally spaced by h seconds. Include the one-train case.', tests:[[{n:4,h:120},360],[{n:1,h:90},0],[{n:7,h:60},360]], units:{n:'',h:'s'}, result:'s' },
  { title:'Affine function', task:'Implement a function of x that doubles its argument and adds three. Test zero and negative inputs.', tests:[[{x:2},7],[{x:0},3],[{x:-5},-7]], units:{x:''}, result:'' }
]
export function evaluateExercise(index:number,expr:string) {
  const task = exercises[index]
  const dimensions = checkUnits(expr,task.units,task.result)
  const rows = task.tests.map(([args,expected]) => {
    const actual = evalWith(expr,args)
    return {args,actual,expected,pass:actual!==null && Math.abs(actual-expected)<1e-8}
  })
  return {dimensions,rows}
}
