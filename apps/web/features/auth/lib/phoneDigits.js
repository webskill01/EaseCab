/**
 * 10-digit Indian mobile from a typed, pasted or autofilled value. Drops a leading
 * +91 / 91 / 0 only when a full number follows, so a mobile that starts with 91 survives.
 * @param {string} value
 * @returns {string} up to 10 digits
 */
export const toPhoneDigits = (value) =>
  value.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '').slice(0, 10)
