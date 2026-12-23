import {it,expect} from 'vitest'
import {ambiguousOptions} from './seal.ts'
import {usableReply,disciplineChecks} from './api.ts'
it('rejects physically duplicate choices',()=>{
  expect(ambiguousOptions(['1 kW','1000 W'])).toBe(true)
  expect(ambiguousOptions(['1.0','1'])).toBe(true)
  expect(ambiguousOptions(['1 W','1 V'])).toBe(false)
})
it('checks response shape for the requested task',()=>{
  expect(usableReply('check',{verdict:'maybe'})).toBe(false)
  expect(usableReply('check',{verdict:'correct',feedback:'ok'})).toBe(true)
  expect(usableReply('more',{rungs:[]})).toBe(false)
  expect(usableReply('more',{rungs:[{rung:0,items:[]}]})).toBe(true) // nothing new to add is a valid answer
  expect(usableReply('repair',{patches:[]})).toBe(true)
  expect(disciplineChecks('History','')).toContain('primary evidence')
  expect(disciplineChecks('Railway systems','')).toContain('limiting case')
})
it('matches discipline words only in the subject and field', () => {
  expect(disciplineChecks('Cooking', 'Kitchen chemistry')).toBe('')
  expect(disciplineChecks('Mechanics', '')).toContain('limiting case')
  expect(disciplineChecks('Spanish', 'Language')).toContain('register')
  expect(disciplineChecks('Wording', 'Unenglishy')).toBe('')
})
