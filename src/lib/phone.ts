/**
 * Normalizes a phone number to E.164 using the shop's country calling code as the default.
 * Returns null when the result is not a plausible international number.
 */
export function normalizePhone(raw: string, defaultCallingCode: string): string | null {
  let value = raw.trim().replace(/[\s().-]/g, '');
  if (!value) return null;

  if (value.startsWith('00')) value = `+${value.slice(2)}`;

  if (!value.startsWith('+')) {
    const codeDigits = defaultCallingCode.replace(/\D/g, '');
    const national = value.replace(/^0+/, '');
    value =
      national.startsWith(codeDigits) && national.length > codeDigits.length + 4
        ? `+${national}`
        : `+${codeDigits}${national}`;
  }

  return /^\+[1-9]\d{7,14}$/.test(value) ? value : null;
}
