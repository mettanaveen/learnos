export const courseIdOf = (conceptId: string) => conceptId.replace(/^f:/, '').split('.')[0] // a formula card id f:course.n:rung belongs to its course
