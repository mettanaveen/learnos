import { useEffect, useState } from 'react'
import { splitMath } from '../engine/latex.ts'

// Spoken text: no source markers, markdown symbols or links. A formula cannot be read out well, so the voice says that there is one on the screen; a lone letter or number is simply read.
const GAP = '\u0000'
function speakable(t: string): string {
  return splitMath(t)
    .map((g) => (!g.math ? g.s : /^\s*([A-Za-z]|\d+(\.\d+)?)\s*$/.test(g.s) ? g.s : GAP))
    .join('')
    .replace(/\[S\d+\]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#>~|]/g, '')
    .replace(new RegExp(`${GAP}(\\s*${GAP})*`, 'g'), GAP) // said once for a run of formulas
    .replace(new RegExp(`${GAP}(?=\\s*([.,;:!?)]|$))`, 'g'), ' formula on the screen')
    .replaceAll(GAP, ' formula on the screen, ')
    .replace(/\s+/g, ' ')
    .trim()
}

const localVoices = (s: SpeechSynthesis) => s.getVoices().filter((v) => v.localService === true)

// Only on-device voices are used, so the lesson text never goes to a cloud voice service.
export default function ReadAloud({ text }: { text: string }) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined
  const [has, setHas] = useState(() => !!synth && localVoices(synth).length > 0)
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => {
    if (!synth) return
    const upd = () => setHas(localVoices(synth).length > 0)
    upd()
    synth.addEventListener?.('voiceschanged', upd)
    return () => synth.removeEventListener?.('voiceschanged', upd)
  }, [synth])

  useEffect(() => {
    setSpeaking(false)
    return () => synth?.cancel()
  }, [synth, text])

  if (!synth || !has) return null

  const listen = () => {
    const u = new SpeechSynthesisUtterance(speakable(text))
    const local = localVoices(synth)
    const voice = local.find((v) => v.lang.toLowerCase().startsWith('en')) ?? local[0]
    if (voice) { u.voice = voice; u.lang = voice.lang }
    u.onend = u.onerror = () => setSpeaking(false)
    synth.cancel()
    synth.speak(u)
    setSpeaking(true)
  }
  const stop = () => { synth.cancel(); setSpeaking(false) }

  return speaking
    ? <button type="button" className="link small" onClick={stop}>Stop</button>
    : <button type="button" className="link small" onClick={listen}>Listen</button>
}
