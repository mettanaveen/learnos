import { describe, expect, it } from 'vitest'
import { plainTitle } from './outline.ts'

describe('course title is the subject only', () => {
  it.each([
    ['Power Electronics: Fundamentals, Topologies and Analysis at RWTH Aachen', 'RWTH Aachen University', 'Power Electronics: Fundamentals, Topologies and Analysis'],
    ['Computational Fluid Dynamics (RWTH Aachen Master)', 'RWTH Aachen', 'Computational Fluid Dynamics'],
    ['Machine Tool Design and Analysis — RWTH Aachen Masters (Ultra)', 'RWTH Aachen University', 'Machine Tool Design and Analysis'],
    ['Railway Control Systems and Train Protection', 'RWTH Aachen', 'Railway Control Systems and Train Protection'],
    ['Master Theorem and Recurrences', '', 'Master Theorem and Recurrences'], // a level word inside the subject stays
    ['Photosynthesis (Basic)', undefined, 'Photosynthesis'],
    ['Indian Constitution', 'India', 'Indian Constitution'],
    ['Limits', 'MIT', 'Limits'],
    ['Mitosis and Meiosis', 'MIT', 'Mitosis and Meiosis'],
    ['History of Rome', 'Rome', 'History of Rome'],
    ['Elections in India', 'India', 'Elections in India'],
    ['Linear Algebra in MIT', 'MIT', 'Linear Algebra'],
    ['Linear Algebra, MIT', 'MIT', 'Linear Algebra'],
    ['RWTH Aachen', 'RWTH Aachen', 'RWTH Aachen'], // nothing left: keep the original rather than an empty name
  ])('%s', (title, place, want) => expect(plainTitle(title, place)).toBe(want))
})
