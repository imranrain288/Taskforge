/**
 * Input sanitization utility to prevent Stored and Reflected XSS.
 * Removes hazardous script tags, javascript: pseudo-protocols, and inline event handlers.
 */
export function sanitizeString(input: string | null | undefined): string {
  if (!input) return "";

  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, "")
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, "")
    .replace(/javascript\s*:/gi, "disabled:")
    .replace(/\s*on\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
}

/**
 * Escapes characters for safe CSV generation to prevent CSV Injection (Formula Injection).
 * Prepend a single quote if the field begins with '=', '+', '-', or '@'.
 */
export function sanitizeCsvField(val: unknown): string {
  if (val === null || val === undefined) return '""';
  let str = String(val).replace(/"/g, '""');

  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  return `"${str}"`;
}

