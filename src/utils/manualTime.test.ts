import { describe, expect, it } from 'vitest'
import { normalizeManualTime } from './manualTime'

describe('normalizeManualTime', () => {
  it.each([
    ['11','11:00'], ['12','12:00'], ['9','09:00'], ['00','00:00'], ['0','00:00'],
    ['930','09:30'], ['1130','11:30'], ['0905','09:05'], ['0000','00:00'],
    ['9:05','09:05'], ['9:5','09:05'], ['11.30','11:30'], ['23:59','23:59'],
    [' 8 ','08:00'], ['', ''], ['   ', ''],
  ])('normalizes %j to %j', (raw,expected) => {
    expect(normalizeManualTime(raw)).toBe(expected)
  })
  it.each(['24','25','2400','1260','999','12:60','24:00','12:','1:','8h30','1a230','12345','-1','1:2:3','9.','12:000','ab'])('rejects invalid input %j', raw => {
    expect(normalizeManualTime(raw)).toBeNull()
  })
})
