import test from 'node:test'
import assert from 'node:assert/strict'
import { occupancyBand,occupancyRate,occupancyLabel } from '../src/lib/occupancy.ts'

test('occupancy uses exact capacity and the specified threshold boundaries',()=>{
  assert.equal(occupancyBand(7,10),'green')
  assert.equal(occupancyBand(699,1000),'yellow')
  assert.equal(occupancyBand(4,10),'yellow')
  assert.equal(occupancyBand(399,1000),'red')
  assert.equal(occupancyBand(0,10),'red')
  assert.equal(occupancyBand(0,0),'neutral')
  assert.equal(occupancyLabel(undefined,4),'Unavailable')
  assert.equal(occupancyRate(1,4),25)
})
