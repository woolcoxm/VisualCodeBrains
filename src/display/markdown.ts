import { escapeHtml } from './highlight';

/** Inline Markdown: `code` and **bold**. Everything else is shown as it was written, escaped. */
export function inlineMarkdown(text: string): string {
  return text
    .split(/(`[^`]+`|\*\*[^*]+\*\*)/g)
    .map((part, index) => {
      if (index % 2 === 0) {
        return escapeHtml(part);
      }
      return part.startsWith('`')
        ? `<code>${escapeHtml(part.slice(1, -1))}</code>`
        : `<strong>${inlineMarkdown(part.slice(2, -2))}</strong>`;
    })
    .join('');
}

/** Paragraphs separated by blank lines. A single line break becomes `<br>`. */
export function paragraphs(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${inlineMarkdown(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');
}
