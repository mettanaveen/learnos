import { describe, expect, it } from 'vitest'
import type { Item } from '../types.ts'
import { gradeNumber, unitProblem } from './grade.ts'

const q = (answerNumber: number, answerUnit: string | null = null, skill?: Item['skill']): Item => ({ id: 'i', kind: 'core', type: 'number', prompt: '', answerNumber, answerUnit, referenceAnswer: '', hints: [], afterwards: '', ...(skill ? { skill } : {}) })
describe('years and counts are exact', () => {
  it.each([[1914, null, '1930'], [1914, null, '1920'], [1789, null, '1799'], [365, 'days', '366'], [365, 'days', '366 days'], [118, null, '117']])('%s %s refuses %s', (n, u, t) => expect(gradeNumber(q(n, u), t)).toBe(false))
  it.each([[1914, null, '1914'], [365, 'days', '365 days'], [365, 'days', '1 year'], [3, null, '2.98'], [6.02e23, null, '6.022e23'], [5, 'km', '5.02']])('%s %s accepts %s', (n, u, t) => expect(gradeNumber(q(n, u), t)).toBe(true))
  it('a calculated or graph-read value keeps the 1% margin', () => {
    expect(gradeNumber(q(1000, null, 'calc'), '998')).toBe(true)
    expect(gradeNumber(q(200, null, 'read'), '201')).toBe(true)
  })
})
describe('typed units', () => {
  it.each([[5, 'km', '5 miles'], [3, 'hours', '3 days'], [10, 'kg', '10 lbs'], [10, 'kg', '10 pounds'], [1, 'atm', '1 bar'], [50, 'USD', '50 EUR'], [50, '€', '50 dollars'], [2, 'months', '2 years'], [50, '$', '€50']])('%s %s refuses %s', (n, u, t) => {
    expect(gradeNumber(q(n, u), t)).toBe(false)
    expect(unitProblem(q(n, u), t)).toBeNull()
  })
  it.each([[5, 'km', '3.107 miles'], [3, 'hours', '0.125 days'], [21, 'days', '3 weeks'], [500, 'mL', '500 ml'], [0.4, 'mol/L', '0.4 M'], [20, '°C', '20 degrees'], [5, 'km', '5 KM'], [50, 'USD', '$50'], [50, 'GBP', '50 pounds'], [10, 'pounds', '10 lbs'], [0.25, null, '25 percent'], [5, 'apples', '5 fruits'], [5, 'm', '5 M'], [5, 'billion dollars', '5 billion dollars']])('%s %s accepts %s', (n, u, t) => {
    expect(gradeNumber(q(n, u), t)).toBe(true)
    expect(unitProblem(q(n, u), t)).toBeNull()
  })
  it('an unknown unit is asked about, not graded', () => {
    expect(unitProblem(q(5, 'km'), '5 furlongs')).toBe('Use km, or type only the number.')
    expect(unitProblem(q(5, 'km'), '5')).toBeNull()
  })
})
describe('commas and signs', () => {
  it.each([[0.125, null, '0,125'], [0.5, null, '0,500'], [1234.567, null, '1234,567'], [100000, null, '1,00,000'], [1234567, null, '12,34,567'], [100000, '₹', '₹1,00,000'], [1000, null, '1,000'], [1234567.5, null, '1,234,567.5'], [1.5, null, '1,5'], [-5, 'USD', '-$5'], [-50, '€', '−€50'], [5, 'USD', '$5']])('%s %s accepts %s', (n, u, t) => expect(gradeNumber(q(n, u), t)).toBe(true))
  it.each([[125, null, '0,125'], [1, null, '1,00,000'], [1234567, null, '1234,567'], [5, 'USD', '-$5']])('%s %s refuses %s', (n, u, t) => expect(gradeNumber(q(n, u), t)).toBe(false))
  it('a price range is still unreadable', () => expect(gradeNumber(q(5, 'USD'), '$5-$10')).toBe(false))
})
describe('units written with powers, words or a Greek mu', () => {
  it.each([[9.8, 'm/s^2', '9.8 m s⁻²'], [9.8, 'm/s²', '9.8 m·s⁻²'], [1000, 'kg/m^3', '1000 kg m⁻³'], [9.8, 'm/s^2', '9.8 metres per second squared'], [12, 'm^2', '12 metres squared'], [2, 'm³', '2 metres cubed'], [9.8, 'm s⁻²', '9.8 m/s^2'], [9.8, 'm s⁻²', '980 cm/s^2'], [5, 'm/s', '5 m s⁻¹'], [5, 'μm', '5 μm'], [5, 'μm', '5 µm'], [5, 'µm', '5 μm'], [5, 'μm', '5000 nm']])('%s %s accepts %s', (n, u, t) => {
    expect(gradeNumber(q(n, u), t)).toBe(true)
    expect(unitProblem(q(n, u), t)).toBeNull()
  })
  it.each([[9.8, 'm s⁻²', '9.8 km/s^2'], [5, 'μm', '5 mm'], [9.8, 'm/s^2', '9.8 m s⁻¹']])('%s %s refuses %s', (n, u, t) => expect(gradeNumber(q(n, u), t)).toBe(false))
})
