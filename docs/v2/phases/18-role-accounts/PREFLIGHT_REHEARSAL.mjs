import {readFileSync,readdirSync,mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import process from 'node:process'
import console from 'node:console'
// Run from repository root with the disposable embedded-postgres installation directory.
const [dependencyRoot, suppliedPort] = process.argv.slice(2)
assert(dependencyRoot, 'Usage: node docs/v2/phases/18-role-accounts/PREFLIGHT_REHEARSAL.mjs <embedded-postgres installation directory> [port]')
const port = Number(suppliedPort ?? 55569)
assert(Number.isInteger(port) && port >= 1024 && port <= 65535, 'Choose an unused local port.')
const { default: EmbeddedPostgres } = await import(pathToFileURL(resolve(dependencyRoot,'node_modules/embedded-postgres/dist/index.js')).href)
const pg=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'atithi-role-audit-')),port,user:'postgres',password:randomUUID(),persistent:false,postgresFlags:['-c','listen_addresses=127.0.0.1'],onLog:()=>{}})
await pg.initialise();await pg.start()
const c=pg.getPgClient()
try{
 await c.connect()
 await c.query(`create role anon; create role authenticated; create role service_role;
 create schema extensions; create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
 create table auth.identities(user_id uuid,provider_id text,provider text,identity_data jsonb);
 create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
 create schema cron; create table cron.job(jobname text,active boolean); insert into cron.job values('atithi-expire-holds',true);`)
 for(const f of readdirSync('supabase/migrations').filter(x=>x.endsWith('.sql')&&!x.endsWith('_hold_cleanup.sql')&&x<'20261221000100_membership_lifecycle.sql').sort()){
  try{await c.query('begin;\n'+readFileSync('supabase/migrations/'+f,'utf8')+'\ncommit;')}catch(e){console.error(f,e.message);throw e}
 }
 const ids=Array.from({length:8},()=>randomUUID()),[owner,staff,multi,legacyStaff,stale,unverified,guest,duplicate]=ids
 const [hotelA,hotelB]=[randomUUID(),randomUUID()]
 for(const [id,slug] of [[hotelA,'audit-hotel-a'],[hotelB,'audit-hotel-b']]) await c.query("insert into atithi_private.properties(id,slug,name) values($1,$2,$2)",[id,slug])
 for(const [id,email] of [[owner,'owner@example.invalid'],[staff,'staff@example.invalid'],[multi,'multi@example.invalid'],[legacyStaff,'legacy-staff@example.invalid'],[stale,'stale@example.invalid'],[unverified,'unverified@example.invalid'],[guest,'duplicate@example.invalid'],[duplicate,'duplicate@example.invalid']]){
  await c.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",[id,email])
  if(id!==unverified)await c.query("insert into auth.identities(user_id,provider_id,provider,identity_data) values($1::uuid,$1::text,'google',jsonb_build_object('email',$2::text,'email_verified',true))",[id,email])
 }
 await c.query("insert into atithi_private.role_allowlist values('owner@example.invalid','owner'),('legacy-staff@example.invalid','staff'),('future@example.invalid','owner')")
 for(const [hotel,user,role] of [[hotelA,owner,'manager'],[hotelA,staff,'receptionist'],[hotelA,multi,'manager'],[hotelB,multi,'receptionist'],[hotelA,unverified,'manager']])await c.query("insert into atithi_private.property_memberships(property_id,user_id,role) values($1,$2,$3)",[hotel,user,role])
 await c.query("insert into atithi_private.property_memberships(property_id,user_id,role) values(atithi_private.legacy_property(),$1,'owner')",[stale])
 for(const [email,who] of [['owner@example.invalid',owner],['staff@example.invalid',owner],['future@example.invalid',guest]])await c.query("insert into atithi_private.property_invitations(property_id,email,role,invited_by) values(atithi_private.legacy_property(),$1,'manager',$2)",[email,who])
 const results=await c.query(readFileSync('docs/v2/phases/18-role-accounts/PREFLIGHT.sql','utf8'))
 const rows=results.flatMap(r=>r.rows??[]), actual=Object.fromEntries(rows.map(({check_name,affected})=>[check_name,Number(affected)]))
 for(const [name,count] of Object.entries({verified_accounts:7,guest_by_membership:4,owner_only:0,single_staff_only:1,mixed_owner_and_staff:1,multiple_staff_hotels:1,multiple_stored_staff_assignments:1,duplicate_verified_email_groups:1,legacy_staff_without_active_staff_hotel:1,stored_memberships_without_verified_identity:1,stale_legacy_owner_snapshots:1,legacy_allowlist_without_verified_account:1,unexpired_invitations:3,recipient_no_verified_account:1,recipient_already_owner:1,recipient_already_staff:2,inviter_no_longer_owner:1}))assert.equal(actual[name],count,name)
 console.log('Preflight replay and synthetic conflict counts passed ('+rows.length+' aggregate checks).')
}catch(e){console.error('Audit assertion/setup failure:',e.message);process.exitCode=1}
finally{await c.end().catch(e=>console.error('Connection cleanup:',e.message));await pg.stop().catch(e=>{console.error('Database cleanup:',e.message);process.exitCode=1})}
