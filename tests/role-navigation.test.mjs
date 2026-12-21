import assert from 'node:assert/strict'
import test from 'node:test'
import { roleAllows,roleHome } from '../src/lib/roleNavigation.ts'
const user_id='10000000-0000-4000-8000-000000000001'
const hotel='20000000-0000-4000-8000-000000000002'
const guest={user_id,role:'guest',assigned_hotel_id:null,designation:null,legacy_owner:false}
const owner={...guest,role:'owner'}
const staff={...guest,role:'staff',assigned_hotel_id:hotel,designation:'receptionist'}
test('exclusive role home and routes allow only assigned operational navigation',()=>{
  assert.equal(roleHome(guest),'/')
  assert.equal(roleHome(owner),'/')
  assert.equal(roleHome(staff),'/partner/'+hotel+'/dashboard')
  assert.equal(roleAllows(guest,'/partner/register'),true)
  assert.equal(roleAllows(guest,'/account/invitation'),true)
  assert.equal(roleAllows(owner,'/search'),false)
  assert.equal(roleAllows(owner,'/account/bookings'),false)
  assert.equal(roleAllows(owner,'/account/alerts'),true)
  assert.equal(roleAllows(staff,'/account/alerts'),true)
  assert.equal(roleAllows(staff,'/partner/register'),false)
  assert.equal(roleAllows(staff,'/partner/'+hotel+'/front-desk'),true)
  assert.equal(roleAllows(staff,'/partner/'+hotel+'/rates'),false)
  assert.equal(roleAllows({...staff,designation:'manager'},'/partner/'+hotel+'/rates'),true)
  assert.equal(roleAllows(staff,'/partner/'+user_id+'/dashboard'),false)
  assert.equal(roleAllows(guest,'/partner/'+hotel+'/dashboard'),false)
  assert.equal(roleAllows(guest,'/PARTNER/'+hotel+'/dashboard/'),false)
})
