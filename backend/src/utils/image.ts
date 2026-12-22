/**
 * Image utility functions for parsing and validating data URLs
 */

export type ParsedDataUrl = { mime: string; base64: string; bytes: number };

export const parseDataImage = (dataUrl: string): ParsedDataUrl => {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new Error('Image must be a data URL starting with data:image/');
  }
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new Error('Invalid data URL: missing comma');
  const header = dataUrl.slice(5, comma); // "image/png;base64"
  if (!/;base64$/i.test(header)) throw new Error('Image data URL must be base64-encoded');
  const mime = header.replace(/;base64$/i, '');
  const base64 = dataUrl.slice(comma + 1);
  const bytes = Math.floor(base64.length * 0.75); // rough size
  return { mime, base64, bytes };
};
