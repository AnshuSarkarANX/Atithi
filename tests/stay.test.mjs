import assert from 'node:assert/strict'
import test from 'node:test'
import { URLSearchParams } from 'node:url'
import { nextDay, propertyToday, readStay } from '../src/lib/stay.ts'

test('guest search defaults to one local night across midnight and year boundaries', () => {
  assert.equal(propertyToday(new Date('2030-12-31T18:29:59Z')), '2030-12-31')
  assert.equal(propertyToday(new Date('2030-12-31T18:30:00Z')), '2031-01-01')
  assert.deepEqual(readStay(new URLSearchParams(), '2030-12-31'), {
    valid: true, stay: { check_in: '2030-12-31', check_out: '2031-01-01', guests: '1' },
  })
  assert.equal(nextDay('2032-02-28'), '2032-02-29')
})

test('guest search rejects incomplete, past, impossible and ambiguous bookmarked stays', () => {
  const search = 'check_in=2032-02-29&check_out=2032-03-01&guests=2'
  const valid = value => readStay(new URLSearchParams(value), '2032-01-01').valid
  assert.equal(valid(search + '&room=example'), true)
  for (const invalid of [search.replace('02-29', '02-30'), search.replace('03-01', '02-29'),
    search.replace('2032-02-29', '2031-12-01'), search + '&guests=3', 'guests=1',
    ...['0', '1.5', '32768'].map(value => search.replace('guests=2', 'guests=' + value))]) {
    assert.equal(valid(invalid), false, invalid)
  }
})
