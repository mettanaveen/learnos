// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import ReadAloud from './ReadAloud.tsx'

const spoken: { text: string; voice?: unknown }[] = []
const cancel = vi.fn()
function mock(voices: object[] | null) {
  if (voices === null) { Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true }); return }
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: { getVoices: () => voices, speak: (u: { text: string; voice?: unknown }) => spoken.push(u), cancel, addEventListener: vi.fn(), removeEventListener: vi.fn() },
  })
}

beforeEach(() => {
  spoken.length = 0
  cancel.mockClear()
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; voice?: unknown; lang = ''; constructor(t: string) { this.text = t } })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('ReadAloud', () => {
  it('renders nothing when unsupported', () => {
    mock(null)
    const { container } = render(<ReadAloud text="hi" />)
    expect(container.innerHTML).toBe('')
  })
  it('renders nothing with only cloud voices', () => {
    mock([{ localService: false, lang: 'en-US' }])
    const { container } = render(<ReadAloud text="hi" />)
    expect(container.innerHTML).toBe('')
  })
  it('speaks cleaned text with a local voice, and Stop cancels', () => {
    const local = { localService: true, lang: 'en-GB' }
    mock([{ localService: false, lang: 'en-US' }, local])
    render(<ReadAloud text={'Force is $F=ma$ **here** [S1] see https://x.org now \\(a^2\\).'} />)
    fireEvent.click(screen.getByText('Listen'))
    expect(spoken[0].text).toBe('Force is formula on the screen, here see now formula on the screen.')
    expect(spoken[0].voice).toBe(local)
    cancel.mockClear()
    fireEvent.click(screen.getByText('Stop'))
    expect(cancel).toHaveBeenCalled()
    expect(screen.getByText('Listen')).toBeTruthy()
  })
  it('says that a formula is on the screen, reads a lone letter or number, and leaves prices alone', () => {
    mock([{ localService: true, lang: 'en-GB' }])
    const said = (text: string) => { render(<ReadAloud text={text} />); fireEvent.click(screen.getByText('Listen')); cleanup(); return spoken.at(-1)!.text }
    expect(said('The rate is $$\\frac{dy}{dx}$$ at each point.')).toBe('The rate is formula on the screen, at each point.')
    expect(said('Here $m$ is the mass and \\(3\\) is a count, with $E=mc^2$.')).toBe('Here m is the mass and 3 is a count, with formula on the screen.')
    expect(said('Use $a^2$ $b^2$, then stop.')).toBe('Use formula on the screen, then stop.') // said once for a run of them
    expect(said('It costs $5 and then $10.')).toBe('It costs $5 and then $10.')
  })
  it('ConceptCard passes only the explanation prose', () => {
    const src = readFileSync('src/components/ConceptCard.tsx', 'utf8')
    const mounts = src.match(/<ReadAloud [^>]*>/g) ?? []
    expect(mounts).toEqual(['<ReadAloud text={useHist && newest ? newest.text : shownExplain} />'])
  })
})
