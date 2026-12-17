// Disposable PostgreSQL only. No application credentials or linked project access.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import process from 'node:process'

const { default: EmbeddedPostgres } = await import(pathToFileURL(resolve(process.argv[2],
  'node_modules/embedded-postgres/dist/index.js')).href)
const pg = new EmbeddedPostgres({
  databaseDir: mkdtempSync(join(tmpdir(), 'atithi-property-')), port: 55472,
  user: 'postgres', password: randomUUID(), persistent: false,
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1'], onLog: () => {},
})
const sql = file => readFileSync('supabase/' + file, 'utf8')
const migrations = readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()
const target = '20261217000100_property_foundation.sql'
assert(migrations.includes(target))
const migration = sql('migrations/' + target)
const membershipMigration = sql('migrations/20261217000200_property_team.sql')
const registrationMigration = sql('migrations/20261217000300_registration.sql') + '\n' + sql('migrations/20261217000400_workspace.sql') +
  '\n' + sql('migrations/20261217000500_property_inventory.sql') + '\n' + sql('migrations/20261217000600_rates.sql') +
  '\n' + sql('migrations/20261217000700_marketplace.sql')
const tables = ['public.rooms','public.meal_options','public.bookings','atithi_private.inventory_settings',
  'atithi_private.room_categories','atithi_private.inquiries','atithi_private.notifications',
  'atithi_private.profiles','atithi_private.role_allowlist']

await pg.initialise()
await pg.start()
const client = pg.getPgClient()
const query = text => client.query(text)
async function snapshot() {
  const result = {}
  for (const table of tables) {
    const { rows } = await query(`select (to_jsonb(t)-'property_id'-'room_type_id')::text as original
      from ${table} t order by original`)
    result[table] = rows.map(row => row.original)
  }
  return result
}
async function checkSuites(inUpgrade = false) {
  for (const file of readdirSync('supabase/tests').filter(f => f.endsWith('.sql')).sort()) {
    const suite = sql('tests/' + file)
    if (inUpgrade) {
      // Preserve the outer transaction so the same cluster can test a fresh install.
      assert.match(suite, /^begin;\s*$/m)
      assert.match(suite, /rollback;\s*$/)
      await query(suite.replace(/^begin;/m, 'savepoint suite;')
        .replace(/rollback;\s*$/, 'rollback to suite; release savepoint suite;'))
    } else {
      await query(suite)
    }
    process.stdout.write(file + ' passed\n')
  }
}
try {
  await client.connect()
  process.stdout.write((await query('show server_version')).rows[0].server_version + '\n')
  await query(`create role anon; create role authenticated; create role service_role;
    create schema extensions; create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
    create table auth.identities(user_id uuid,provider_id text,provider text,identity_data jsonb);
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
    create schema cron; create table cron.job(jobname text,active boolean);
    insert into cron.job values('atithi-expire-holds',true);`)
  for (const file of migrations.filter(f => f < target && !f.endsWith('_hold_cleanup.sql'))) {
    await query('begin;\n' + sql('migrations/' + file) + '\ncommit;')
  }
  // Start with an empty V1 schema. Roll back the entire upgrade rehearsal
  // before exercising the independent clean install on the same server.
  await query('begin')
  await query(sql('seed.sql').replace(/^begin;|^commit;/gm, ''))
  await query(sql('tests/fixtures/property-upgrade.sql'))
  const before = await snapshot()
  await query('savepoint corrupt')
  await query(`alter table public.rooms drop constraint rooms_category_id_fkey;
    update public.rooms set category_id=gen_random_uuid() where code='PINE'`)
  await assert.rejects(query(migration), {code: '23503'})
  await query('rollback to corrupt')
  assert.equal((await query("select to_regclass('atithi_private.properties') as id")).rows[0].id, null)
  assert.deepEqual(await snapshot(), before)
  await query(migration)
  assert.deepEqual(await snapshot(), before)
  assert.deepEqual((await query('select user_id,role from atithi_private.property_memberships')).rows,
    [{ user_id: '61000000-0000-4000-8000-000000000001', role: 'owner' }])
  await query(sql('tests/fixtures/verify-upgrade.sql'))
  // Simulate a revocation and a new owner between the two phase migrations.
  await query('savepoint changed_owners')
  const replacement = await query("select email from atithi_private.role_allowlist where role='staff'")
  await query(`update atithi_private.role_allowlist set role=case role
    when 'staff' then 'owner' else 'staff' end`)
  await query(membershipMigration)
  const reconciled = await query(`select u.email from atithi_private.property_memberships m
    join auth.users u on u.id=m.user_id where m.role='owner'`)
  assert.deepEqual(reconciled.rows, replacement.rows)
  await query('rollback to changed_owners')
  await query(membershipMigration)
  await query(registrationMigration)
  assert.deepEqual(await snapshot(), before)
  process.stdout.write('Upgrade and rollback passed. Original rows ' +
    JSON.stringify(Object.fromEntries(Object.entries(before).map(([k,v]) => [k,v.length]))) + '\n')
  await checkSuites(true)
  await query('rollback')
  process.stdout.write('Clean replay with seed applied twice\n')
  await query('begin;\n' + migration + '\n' + membershipMigration + '\n' + registrationMigration + '\ncommit;')
  await query(sql('seed.sql'))
  const seeded = await snapshot()
  await query(sql('seed.sql'))
  assert.deepEqual(await snapshot(), seeded)
  await checkSuites()
  // Two independent connections race to save the same optional choice.
  const owner = randomUUID()
  const hotel = randomUUID()
  await client.query("insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())",
    [owner,owner+'@example.invalid'])
  await client.query(`insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true)
    from auth.users where id=$1`, [owner])
  await client.query("select public.atithi_registration($1,'create',$2)",
    [owner,{property_id:hotel,details:{name:'Fixture',state:'Assam',locality:'Hill'}}])
  await client.query("update atithi_private.properties set status='published' where id=$1",[hotel])
  const other = pg.getPgClient()
  await other.connect()
  try {
    const results = await Promise.allSettled([client,other].map(connection =>
      connection.query("select public.atithi_registration($1,'complete',$2)",
        [owner,{property_id:hotel,revision:1,details:{facilities:['Parking']}}])))
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
    assert.equal(results.find(r=>r.status==='rejected').reason.code,'PT409')
    assert.equal((await client.query('select * from atithi_private.profile_milestones where property_id=$1',[hotel])).rowCount,1)
    process.stdout.write('Concurrent facilities save passed\n')
    const rpc = 'select public.atithi_property_inventory($1,$2,$3) as result'
    const stock = await client.query(rpc,[owner,hotel,{kind:'type',name:'Twin',beds:'2 singles',capacity:'2',rate:'2000',advance:'0'}])
    const type = stock.rows[0].result.types[0]
    const batches = await Promise.allSettled([client,other].map((connection,i)=>
      connection.query(rpc,[owner,hotel,{kind:'room',type_id:type.id,numbers:[String(101+i),'103'],active:true}])))
    assert.equal(batches.filter(r=>r.status==='fulfilled').length,1)
    assert.equal(batches.find(r=>r.status==='rejected').reason.code,'PT409')
    assert.equal((await client.query('select id from public.rooms where property_id=$1',[hotel])).rowCount,2)
    process.stdout.write('Concurrent overlapping room batches passed\n')
    const unit = (await client.query('select id from public.rooms where property_id=$1 limit 1',[hotel])).rows[0].id
    const conflicts = await Promise.allSettled([
      client.query(`select public.atithi_property_rates($1,$2,'maintenance',
        jsonb_build_object('arrival',current_date+5,'departure',current_date+7,'target',$3::uuid))`,[owner,hotel,unit]),
      other.query(`insert into public.bookings(property_id,room_id,is_fixture,guest_name,guest_email,guest_count,
        check_in,check_out,nightly_rate_inr,status) values($1,$2,true,'Fixture','stay@example.invalid',1,
        current_date+6,current_date+8,2000,'confirmed')`,[hotel,unit]),
    ])
    assert.equal(conflicts.filter(r=>r.status==='fulfilled').length,1)
    assert.ok(['PT409','23P01'].includes(conflicts.find(r=>r.status==='rejected').reason.code))
    assert.equal((await client.query('select id from atithi_private.room_allocations where room_id=$1',[unit])).rowCount,1)
    process.stdout.write('Concurrent maintenance and reservation passed\n')
  } finally {
    await other.end()
  }
} finally {
  await client.end()
  await pg.stop()
}
