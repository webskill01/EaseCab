import { it, expect } from 'vitest'
import { toPhoneDigits } from '../phoneDigits'

it.each([
  ['+91 98765 43210', '9876543210'],
  ['919876543210', '9876543210'],
  ['09876543210', '9876543210'],
  ['9198765432', '9198765432'], // a real mobile that starts with 91
  ['98765432109', '9876543210'], // one digit too many
  ['98765', '98765'],
])('%s -> %s', (raw, digits) => expect(toPhoneDigits(raw)).toBe(digits))
