// Run once a minute on a trusted server with environment secrets injected.
import process from 'node:process'
const {SUPABASE_URL,ATITHI_PAYMENT_WORKER_SECRET}=process.env
if(!SUPABASE_URL||!ATITHI_PAYMENT_WORKER_SECRET)throw new Error('Payment worker configuration missing')
const url=new globalThis.URL('/functions/v1/payments',SUPABASE_URL)
if(url.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(url.hostname))throw new Error('HTTPS required')
const response=await globalThis.fetch(url,{method:'POST',redirect:'error',
  headers:{'x-atithi-worker':ATITHI_PAYMENT_WORKER_SECRET},signal:globalThis.AbortSignal.timeout(120000)})
if(!response.ok)throw new Error('Payment worker HTTP '+response.status)
const {checked,failed}=await response.json()
if(!Number.isInteger(checked)||!Number.isInteger(failed))throw new Error('Invalid worker response')
process.stdout.write(JSON.stringify({checked,failed})+'\n')
if(failed)process.exitCode=1
