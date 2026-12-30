const note = { turn: 1, explanation: 'The opening identifies a clear position.' };
export const example = {
  clarity: { ...note, score: 4 }, reasoning: { ...note, score: 3 }, evidence: { ...note, score: 2 },
  strength: note, concern: { ...note, type: 'evidence gap' },
  revision: { ...note, example: 'Compare two specific outcomes.' },
  nextExercise: 'Name one measurable outcome.',
};
