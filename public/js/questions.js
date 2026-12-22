// The feedback questions, shared by the screens (which ask them) and the server (which only accepts these answers).
export const LEVEL_OPTIONS = [['too-easy', 'Too easy'], ['bit-easy', 'A bit easy'], ['just-right', 'Just right'], ['bit-hard', 'A bit hard'], ['too-hard', 'Too hard']];
export const PROBLEM_OPTIONS = [['wrong', 'A wrong answer'], ['confusing', 'Confusing wording'], ['giveaway', 'Gave the answer away'], ['obscure', 'Too obscure'], ['repeat', 'Seen it before'], ['none', 'No problems']];
export const COMMENT_MAX = 300;
// No typed comments from boards made for under 13s.
export const commentAllowed = (band) => band === 'teens' || band === 'adults';

// The follow-ups, one at a time, after the star rating. All optional.
export function followUps({ level, categories, band }) {
  const cats = categories.map((c) => [c, c]);
  return [
    { id: 'level', title: 'Was it too easy or too hard?', options: LEVEL_OPTIONS },
    level !== 'too-easy' && { id: 'hard', title: 'Any categories too hard?', options: cats, multi: true },
    level !== 'too-hard' && { id: 'easy', title: 'Any categories too easy?', options: cats, multi: true },
    { id: 'fun', title: 'Which categories were the most fun?', options: cats, multi: true },
    { id: 'problems', title: 'Did any clues have a problem?', options: PROBLEM_OPTIONS, multi: true },
    commentAllowed(band) && { id: 'comment', title: 'What would make the questions better?', text: true },
  ].filter(Boolean);
}
