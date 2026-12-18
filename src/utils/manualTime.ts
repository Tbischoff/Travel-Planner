/**
 * Normalize manually entered local wall-clock times. An empty string clears an
 * optional time; null represents an invalid input and must never be persisted.
 */
export function normalizeManualTime(raw: string): string | null {
  const value = raw.trim()
  if (!value) return ''
  let hour: number, minute: number
  if (/^\d{1,2}$/.test(value)) {
    hour = Number(value)
    minute = 0
  } else if (/^\d{3,4}$/.test(value)) {
    hour = Number(value.slice(0, -2))
    minute = Number(value.slice(-2))
  } else {
    const parts = value.match(/^(\d{1,2})[:.](\d{1,2})$/)
    if (!parts) return null
    hour = Number(parts[1])
    minute = Number(parts[2])
  }
  if (hour > 23 || minute > 59) return null
  return String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0')
}
