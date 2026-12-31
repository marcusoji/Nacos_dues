const ACRONYMS = new Set(['nacos', 'delsu', 'nss', 'sug', 'ict', 'jamb', 'waec', 'ext', 'id']);

/** Trim, collapse spaces and apply sentence case while keeping known acronyms readable. */
export function sentenceCase(value: string): string {
  const words = value.replace(/\s+/g, ' ').trim().toLocaleLowerCase('en-NG').split(' ');
  let startOfSentence = true;
  return words.map((word) => {
    const leading = word.match(/^[^a-z0-9]*/)?.[0] ?? '';
    const bare = word.slice(leading.length);
    let next = word;
    if (ACRONYMS.has(bare.replace(/[^a-z]/g, ''))) next = `${leading}${bare.toLocaleUpperCase('en-NG')}`;
    else if (bare && startOfSentence) next = `${leading}${bare.charAt(0).toLocaleUpperCase('en-NG')}${bare.slice(1)}`;
    startOfSentence = /[.!?]$/.test(word);
    return next;
  }).join(' ');
}

export const normalizeMatric = (value: string) => value.toUpperCase();
export const normalizeEmail = (value: string) => value.toLowerCase();
export const normalizeIdentifier = (value: string) => value.includes('@') ? normalizeEmail(value) : normalizeMatric(value);
