/**
 * How a pinned note says which hint it belongs to. VS Code copies this value into the
 * `comment` context key, which is what the "Show me" menu on the note matches against.
 * It has to agree with the `comments/comment/title` menu in package.json.
 */
export const NOTE_CONTEXT_PREFIX = 'brain-hint:';

/**
 * The id of the hint an action was about. VS Code passes different things depending on
 * where the action came from: a bare id from a hover link, or the note's context value
 * (or the note itself) from a menu on the note.
 */
export function hintIdFrom(argument: unknown): string | undefined {
  let id: unknown = argument;
  if (typeof argument === 'object' && argument !== null) {
    const note = argument as { contextValue?: unknown; hintId?: unknown };
    id = note.hintId ?? note.contextValue;
  }
  if (typeof id !== 'string') {
    return undefined;
  }
  return id.startsWith(NOTE_CONTEXT_PREFIX) ? id.slice(NOTE_CONTEXT_PREFIX.length) : id;
}
