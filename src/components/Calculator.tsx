import {useState} from 'react'
import {evalCalc} from '../engine/calc.ts'
import {convert} from '../engine/units.ts'

const groups = [
  ['Speed','km/h','m/s'], ['Length','m','km','cm','mm'], ['Time','s','min','h'],
  ['Mass','kg','g'], ['Voltage','V','kV','mV'], ['Current','A','mA'], ['Resistance','ohm','kohm'],
  ['Power','W','kW'], ['Energy','J','kJ'], ['Force','N','kN'],
  ['Pressure','Pa','kPa'], ['Temperature','°C','K','°F']
]
const fmt=(n:number)=>String(Number(n.toPrecision(12)))
export default function Calculator({mode='both'}:{mode?:'both'|'calculator'|'converter'}){
  const [expr,write]=useState('')
  const [answer,set]=useState('')
  const [value,change]=useState('36')
  const [from,start]=useState('km/h')
  const [to,end]=useState('m/s')
  const targets=(u:string)=>groups.find(g=>g.includes(u))!.slice(1).filter(x=>x!==u)
  const n=Number(value)
  const result=value.trim() && Number.isFinite(n)?convert(n,from,to):null
  const offset=convert(0,from,to)
  const one=convert(1,from,to)
  function calculate(){
    const a=evalCalc(expr.replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-'))
    set(a===null||!Number.isFinite(a)?'Check the expression.':fmt(a))
  }
  return <div className="workcalc">
    {mode!=='converter'&&<><label>Expression<input aria-label="Expression" placeholder="(24 + 6) ÷ 3" maxLength={150} value={expr}
      onChange={e=>{write(e.target.value);set('')}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();calculate()}}}/></label>
    <output aria-label="Result">{answer}</output>
    <div className="keygrid">{['C','(',')','⌫','7','8','9','÷','4','5','6','×','1','2','3','−','0','.','=','+'].map(k=>
      <button key={k} type="button" className={k==='='?'primary':''} onClick={()=>{
        if(k==='='){calculate();return}
        const base=answer && Number.isFinite(Number(answer))?('÷×−+'.includes(k)?answer:''):expr
        write(k==='C'?'':k==='⌫'?expr.slice(0,-1):(base+k).slice(0,150));set('')
      }}>{k}</button>)}</div>
    </>}
    {mode!=='calculator'&&<details open={mode==='converter'?true:undefined}><summary>Convert units</summary>
      <label>Value<input type="number" step="any" value={value} onChange={e=>change(e.target.value)}/></label>
      <div className="unitpair">
        <label>From<select value={from} onChange={e=>{const u=e.target.value;start(u);end(targets(u)[0])}}>
          {groups.map(([name,...units])=><optgroup key={name} label={name}>{units.map(u=><option key={u}>{u}</option>)}</optgroup>)}
        </select></label>
        <button type="button" aria-label="Swap units" onClick={()=>{start(to);end(from)}}>⇄</button>
        <label>To<select value={to} onChange={e=>end(e.target.value)}>{targets(from).map(u=><option key={u}>{u}</option>)}</select></label>
      </div>
      {result!==null && Number.isFinite(result) && offset!==null && one!==null?
        <div aria-live="polite"><strong>{fmt(n)} {from} = {fmt(result)} {to}</strong>
          <p className="small">{from==='km/h'?'A kilometre is 1,000 metres and an hour is 3,600 seconds. Multiply by 1,000 and divide by 3,600.':
            from==='m/s'?'Multiply by 3,600 seconds per hour and divide by 1,000 metres per kilometre.':
            <>Multiply by {fmt(one-offset)}{offset!==0?' then '+(offset>0?'add ':'subtract ')+fmt(Math.abs(offset)):''}.</>}</p>
        </div>:<p>Enter a finite value to convert.</p>}
    </details>}
  </div>
}
