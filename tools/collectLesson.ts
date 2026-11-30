/**
 * Puts the notes of every stretch of a lesson in order, as one transcript: what the
 * learner did and said, and what the instructor answered. A lesson that runs for hours is
 * run in stretches, and each stretch's notes begin with the tail of the one before, so
 * the same reply is in several of them; each is kept once, where it first came.
 *
 *   node out/tools/collectLesson.js build/demo > build/demo/lesson.md
 *
 * The folders are the last stretch's notes and the earlier ones beside it (run-1, run-2,
 * …), in the order they were run.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';

/** One stretch's notes, in the order they were written: a turn of the learner, then the instructor's reply. */
function turnsOf(folder: string): string[] {
  const conversation = path.join(folder, 'conversation.md');
  if (!existsSync(conversation)) {
    return [];
  }
  const text = readFileSync(conversation, 'utf8');
  const turns: string[] = [];
  // "**Brain:**" opens each reply, and "**Learner:**" what came before it.
  const parts = text.split(/^(?=\*\*(Brain|Learner):\*\*)/m);
  let learner = '';
  for (const part of parts) {
    if (part.startsWith('**Learner:**')) {
      learner = part.trim();
    } else if (part.startsWith('**Brain:**')) {
      turns.push(`${learner}\n\n${part.trim()}`);
      learner = '';
    }
  }
  return turns;
}

/** The key of a turn: the instructor's first words, which no two replies share. */
const keyOf = (turn: string): string => {
  const reply = turn.split('**Brain:**')[1] ?? '';
  return reply.trim().slice(0, 160);
};

const latest = process.argv[2] ?? 'build/demo';
const earlier = readdirSync(latest)
  .filter((name) => /^run-\d+$/.test(name))
  .sort((one, other) => Number(one.slice(4)) - Number(other.slice(4)))
  .map((name) => path.join(latest, name));
const seen = new Set<string>();
const out: string[] = ['# The lesson, as it happened', ''];
for (const folder of [...earlier, latest]) {
  for (const turn of turnsOf(folder)) {
    const key = keyOf(turn);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(turn, '', '---', '');
  }
}
process.stdout.write(out.join('\n'));
console.error(`${seen.size} turns, from ${earlier.length} earlier stretch(es) and the last one`);
