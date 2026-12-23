import { describe, expect, it } from 'vitest'
import { matchShelf } from './shelfmatch.ts'

// every pair is checked in both directions
const yes = (a: string, b: string) => { expect(matchShelf(a, [b]), `${a} -> ${b}`).toBe(b); expect(matchShelf(b, [a]), `${b} -> ${a}`).toBe(a) }
const no = (a: string, b: string) => { expect(matchShelf(a, [b]), `${a} -> ${b}`).toBeNull(); expect(matchShelf(b, [a]), `${b} -> ${a}`).toBeNull() }

describe('matchShelf: same field', () => {
  it.each([
    ['robotics', 'Robotics'], ['  Robotics ', 'ROBOTICS'],
    ['Bio-informatics', 'Bioinformatics'], ['Machine  Learning', 'Machine-Learning'], ['TCP/IP', 'TCP IP'],
    ['Arts & Crafts', 'Arts and Crafts'], ['Health&Safety', 'Health and Safety'],
    ["Women's Studies", 'Womens Studies'], ['Women’s Studies', "Women's Studies"],
  ])('case, spacing, punctuation, "&": %s ~ %s', yes)
  it.each([
    ['Computer Network', 'Computer Networks'], ['Material Science', 'Materials Science'], ['Math', 'Maths'],
    ['Biotechnology', 'Biotechnologies'], ['Business Process', 'Business Processes'],
  ])('simple plurals: %s ~ %s', yes)
  it.each([
    ['Robotics Engineering', 'Robotics'], ['Soft Robotics Engineering', 'Soft Robotics'], ['Mechanical Engineering', 'Mechanical'],
    ['Electrical & Electronics Engineering', 'Electrical and Electronics'], ['Railway Engineering', 'Railways'],
    ['Economics Studies', 'Economics'], ['Business Studies', 'Business'], ['Sociology Studies', 'Sociology'],
    ['German Basics', 'German'], ['Data Science Fundamentals', 'Data Science'],
    ['Robotics Engineering Basics', 'Robotics'], ['Robotics Basics', 'Robotics Engineering'],
  ])('generic suffixes: %s ~ %s', yes)
})

describe('matchShelf: different fields', () => {
  it.each([
    ['Electrical', 'Electronic'], ['Electrical Engineering', 'Electronic Engineering'], ['Electrical Engineering', 'Electronics'],
    ['Physics', 'Physical Education'], ['Economics', 'Home Economics'],
    ['Computer Science', 'Computer Engineering'], ['Computer Science', 'Computers'], ['Computer Engineering', 'Computers'],
    ['Political Science', 'Politics'], ['Political Science', 'Political Studies'],
    ['Software Engineering', 'Software'], ['Civil Engineering', 'Civil Studies'], ['Civil Engineering', 'Civics'], ['Civil Engineering', 'Civil'],
    ['Chemical Engineering', 'Chemistry'], ['Chemistry Engineering', 'Chemistry'], ['Business Studies', 'Business Law'],
    ['Data Science', 'Data'], ['Data Engineering', 'Data'], ['Data Science', 'Data Engineering'],
    ['Genetic Engineering', 'Genetics'], ['Genetics Engineering', 'Genetics'], ['Physics Engineering', 'Physics'], ['Engineering Physics', 'Physics'],
    ['Mechanical', 'Mechanics'], ['Mechanical Engineering', 'Mechanics'], ['Mechanic', 'Mechanics'],
    ['Materials Science', 'Materials'], ['Materials Engineering', 'Materials Science'],
    ['German', 'German Studies'], ['Technology Studies', 'Technology'], ['Social Studies', 'Social'],
    ['Robotics Engineering', 'Robotics Studies'],
  ])('%s / %s', no)
  it.each(['Engineering', 'Science', 'Studies', 'Basics', 'Fundamentals'])('bare %s matches only itself', (w) => {
    expect(matchShelf(w, ['Robotics', 'Robotics Engineering', 'Computer Science', 'Business Studies', 'German Basics', ''])).toBeNull()
    expect(matchShelf(w.toLowerCase(), ['Robotics', w])).toBe(w)
  })
  it.each([
    ['Securities Law', 'Security Law'], ['Humanities', 'Humanity'], ['Arts', 'Art'], ['News', 'New'], ['Statistic', 'Statistics'],
    ['C', 'C++'], ['C', 'C#'], ['C++', 'C#'], ['Maths 1.1', 'Maths 11'],
  ])('looks alike, is not: %s / %s', no)
})

describe('matchShelf: choosing', () => {
  it('two shelves that both match loosely: unsure', () => {
    expect(matchShelf('Robotics Basics', ['Robotics', 'Robotics Engineering'])).toBeNull()
    expect(matchShelf('Robotics Basics', ['Robotics Engineering', 'Robotics'])).toBeNull()
  })
  it('an exact match always wins', () => {
    for (const s of [['Robotics', 'Robotics Engineering'], ['Robotics Engineering', 'Robotics']]) {
      expect(matchShelf('robotics', s)).toBe('Robotics')
      expect(matchShelf('ROBOTICS ENGINEERING', s)).toBe('Robotics Engineering')
    }
  })
  it('shelves that differ only in case are one shelf, whatever the order', () => {
    for (const s of [['Robotics', 'robotics'], ['robotics', 'Robotics']]) {
      expect(matchShelf('Robotics Engineering', s)).toBe('Robotics')
      expect(matchShelf('ROBOTICS', s)).toBe('Robotics')
      expect(matchShelf('robotics', s)).toBe('robotics')
    }
  })
  it('returns the original spelling and leaves the list alone', () => {
    const s = Object.freeze(['Physics', ' robotics-ENGINEERING ', 'Art']) as string[]
    expect(matchShelf('Robotics', s)).toBe(' robotics-ENGINEERING ')
  })
  it('empty names and names with no letters', () => {
    expect(matchShelf('', ['', 'Robotics'])).toBeNull()
    expect(matchShelf('  ', ['  '])).toBeNull()
    expect(matchShelf('Robotics', [])).toBeNull()
    expect(matchShelf('Robotics', ['', '--'])).toBeNull()
    expect(matchShelf('--', ['...', ''])).toBeNull()
    expect(matchShelf('constructor', ['Robotics constructor'])).toBeNull()
  })
})

describe('matchShelf: names beyond English', () => {
  it.each([
    ['ÖKOLOGIE', 'Ökologie'], ['Ökologie', 'O\u0308kologie'], ['Maschinen-Bau', 'Maschinenbau'], ['génie-civil', 'Génie civil'],
    ['भौतिक-विज्ञान', 'भौतिक विज्ञान'], ['हिन्दी Basics', 'हिन्दी'],
  ])('%s ~ %s', yes)
  it.each([
    ['Schwül', 'Schwul'], ['Résumé', 'Resume'], ['Maschinenbau', 'Bau'], ['कल', 'काल'], ['कला', 'कल'], ['भौतिकी', 'भौतिक'], ['物理', '物理学'],
  ])('%s / %s', no)
})
