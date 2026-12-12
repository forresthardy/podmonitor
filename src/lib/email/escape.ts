/**
 * HTML escaping for email bodies built from LLM output, RSS titles and other
 * untrusted strings. One implementation because every email renderer needs the
 * exact same five replacements — a second copy would drift.
 */

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
