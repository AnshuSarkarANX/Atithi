import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { fetchFoundationStatus } from '@/api/foundation'
import { supabase } from '@/lib/supabase'

function InventoryStatus() {
  const query = useQuery({
    queryKey: ['foundation-status'],
    queryFn: fetchFoundationStatus,
    enabled: Boolean(supabase),
    retry: false,
  })

  if (!supabase) return <p>Set the project URL and publishable key in <code>.env.local</code>, then restart Vite to check the connection.</p>
  if (query.isPending) return <p>Checking inventory…</p>
  if (query.isError) return <div><p>{query.error.message}</p><button onClick={() => void query.refetch()} disabled={query.isFetching}>Retry connection</button></div>
  if (!query.data.rooms && !query.data.meals) return <p>Connected. Inventory is empty. Apply the sample seed to populate this development database.</p>
  return <dl className="grid grid-cols-2 gap-6">
    <div><dt>Rooms</dt><dd>{query.data.rooms}</dd></div>
    <div><dt>Meal options</dt><dd>{query.data.meals}</dd></div>
  </dl>
}

export function FoundationPage() {
  return <main>
    <header>Moi Achhin Hotel &amp; Lodging</header>
    <h1>Atithi</h1>
    <p className="location">Tenga, Arunachal Pradesh</p>
    <Link to="/account">My account</Link>
    <section aria-labelledby="inventory" className="mt-12 border-t border-border pt-4.5">
      <h2 id="inventory">Development inventory</h2>
      <div aria-live="polite"><InventoryStatus /></div>
    </section>
  </main>
}
