import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { ownerInventory, mealCategories, type MealCategory, type InventoryChange, type Room, type Meal, type RoomCategory } from '@/api/inventory'

type ItemSelection = { kind: 'room'; item?: Room } | { kind: 'meal'; item?: Meal }
type Selection = ItemSelection | { kind: 'category'; item?: RoomCategory }
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })

function ItemForm({ selection, categories, save, cancel, busy }: {
  selection: ItemSelection; categories: RoomCategory[]; save: (change: InventoryChange) => void; cancel: () => void; busy: boolean
}) {
  const { kind, item } = selection
  const price = selection.kind === 'room' ? selection.item?.nightly_rate_inr : selection.item?.price_per_serving_inr
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const base = {
      ...(item ? { id: item.id } : { code: String(fields.get('code')) }),
      name: String(fields.get('name')), active: fields.has('active'),
    }
    const amount = Number(fields.get('price'))
    save(kind === 'room'
      ? { ...base, kind, capacity: Number(fields.get('capacity')), nightly_rate_inr: amount, category_id: String(fields.get('category')) }
      : { ...base, kind, price_per_serving_inr: amount, category: fields.get('meal-category') as MealCategory })
  }
  return <form onSubmit={submit}>
    <fieldset disabled={busy}>
      <legend>{item ? 'Edit ' + item.code : 'Add ' + kind}</legend>
      {!item && <label>Code<input name="code" required pattern=".*\S.*" /></label>}
      <label>Name<input name="name" required pattern=".*\S.*" defaultValue={item?.name} /></label>
      {selection.kind === 'meal' && <label>Meal category
        <select name="meal-category" required defaultValue={selection.item?.category ?? ''}>
          <option value="" disabled>Choose a category</option>
          {mealCategories.map(category => <option key={category}>{category}</option>)}
        </select>
      </label>}
      {selection.kind === 'room' && <><label htmlFor="room-category">Room category</label>
        <select id="room-category" name="category" required defaultValue={selection.item?.category_id ?? ''}>
        <option value="" disabled>Choose a category</option>
        {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
      </select></>}
      {selection.kind === 'room' && <label>Guest capacity<input name="capacity" type="number" required
        min="1" max="32767" defaultValue={selection.item?.capacity} /></label>}
      <label>{kind === 'room' ? 'Nightly rate (₹)' : 'Price per serving (₹)'}
        <input name="price" type="number" required min="0" step="0.01" max="99999999.99" defaultValue={price?.toFixed(2)} />
      </label>
      <label><input name="active" type="checkbox" defaultChecked={item?.active ?? true} /> Active</label>
      <button type="submit">Save {kind}</button> <button type="button" onClick={cancel}>Cancel</button>
    </fieldset>
  </form>
}

function CategoryForm({ item, busy, save, cancel }: {
  item?: RoomCategory; busy: boolean; save: (change: InventoryChange) => void; cancel: () => void
}) {
  const [enabled, setEnabled] = useState(item?.advance_booking_enabled ?? false)
  const [percent, setPercent] = useState(item?.advance_percent?.toString() ?? '')
  return <form onSubmit={event => {
    event.preventDefault()
    save({ kind: 'category', ...(item ? { id: item.id } : {}), name: String(new FormData(event.currentTarget).get('name')),
      advance_booking_enabled: enabled, advance_percent: enabled ? Number(percent) : item?.advance_percent ?? null })
  }}><fieldset disabled={busy}>
    <legend>{item ? 'Edit category' : 'Add category'}</legend>
    <label>Category name<input name="name" required maxLength={100} pattern=".*\S.*" defaultValue={item?.name} /></label>
    <label><input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} /> Allow advance booking online</label>
    <label>Advance percentage<input type="number" min="0" max="100" step="0.01" required={enabled} disabled={!enabled}
      value={percent} onChange={event => setPercent(event.target.value)} aria-describedby="advance-help" /></label>
    <p id="advance-help">Share of the total room and meal price due upfront for this category.</p>
    <button type="submit">Save category</button> <button type="button" onClick={cancel}>Cancel</button>
  </fieldset></form>
}

export function OwnerInventory({ session }: { session: Session }) {
  const cache = useQueryClient()
  const queryKey = ['owner-inventory', session.user.id]
  const [selection, select] = useState<Selection | null>(null)
  const [feedback, setFeedback] = useState('')
  const query = useQuery({
    queryKey, queryFn: () => ownerInventory(session.access_token), retry: false, gcTime: 0,
  })
  const mutation = useMutation({
    mutationFn: (change: InventoryChange) => ownerInventory(session.access_token, change),
    onSuccess: (inventory, change) => {
      cache.setQueryData(queryKey, inventory)
      void cache.invalidateQueries({ queryKey: ['foundation-status'] })
      void cache.invalidateQueries({ queryKey: ['availability'] })
      select(null)
      setFeedback(change.kind === 'settings' ? 'Stay settings saved.' : 'Inventory saved.')
    },
  })
  function edit(next: Selection | null) {
    mutation.reset()
    setFeedback('')
    select(next)
  }
  function save(change: InventoryChange) {
    setFeedback('')
    mutation.mutate(change)
  }
  if (query.isPending) return <p role="status">Loading inventory…</p>
  if (query.isError) return <div><p role="alert">{query.error.message}</p>
    <button onClick={() => void query.refetch()} disabled={query.isFetching}>Retry inventory</button></div>
  const { rooms, meals, categories, max_stay_nights } = query.data
  function catalogue(kind: ItemSelection['kind']) {
    const isRoom = kind === 'room'
    const items = isRoom ? rooms : meals
    return <section aria-label={isRoom ? 'Rooms' : 'Meals'}>
      <h2>{isRoom ? 'Rooms' : 'Meal options'}</h2>
      {!items.length && <p>{isRoom ? 'No rooms yet.' : 'No meals yet.'}</p>}
      <ul>{items.map(item => <li key={item.id}>
        <div><strong>{item.name}</strong><p>{item.code} · {item.active ? 'Active' : 'Inactive'} · {'capacity' in item
          ? `${categories.find(category => category.id === item.category_id)?.name} · ${item.capacity} guests · ${rupees.format(item.nightly_rate_inr)} per night`
          : `${item.category ?? 'Category needed'} · ${rupees.format(item.price_per_serving_inr)} per serving`}</p></div>
        <button disabled={mutation.isPending} aria-label={'Edit ' + item.name}
          onClick={() => edit('capacity' in item ? { kind: 'room', item } : { kind: 'meal', item })}>Edit</button>
      </li>)}</ul>
      {selection?.kind === kind
        ? <ItemForm key={selection.item?.id ?? 'new'} selection={selection} categories={categories} busy={mutation.isPending}
            save={save} cancel={() => edit(null)} />
        : <button disabled={mutation.isPending} onClick={() => edit({ kind })}>Add {kind}</button>}
    </section>
  }
  return <div className="inventory-editor">
    <section aria-label="Room categories"><h2>Room categories</h2>
      <ul>{categories.map(category => <li key={category.id}>
        <div><strong>{category.name}</strong><p>{category.advance_booking_enabled
          ? `Online booking · ${category.advance_percent}% advance` : 'Online booking off'}</p></div>
        <button aria-label={'Edit category ' + category.name} disabled={mutation.isPending}
          onClick={() => edit({ kind: 'category', item: category })}>Edit</button>
      </li>)}</ul>
      {selection?.kind === 'category'
        ? <CategoryForm key={selection.item?.id ?? 'new'} item={selection.item} busy={mutation.isPending} save={save} cancel={() => edit(null)} />
        : <button disabled={mutation.isPending} onClick={() => edit({ kind: 'category' })}>Add category</button>}
    </section>
    {catalogue('room')}
    {catalogue('meal')}
    <section aria-label="Stay settings"><h2>Stay settings</h2>
      <form onSubmit={event => {
        event.preventDefault()
        const value = new FormData(event.currentTarget).get('nights')
        save({ kind: 'settings', max_stay_nights: value ? Number(value) : null })
      }}>
        <label>Maximum nights per stay<input key={max_stay_nights ?? 'unset'} type="number" name="nights"
          min="1" max="2147483647" defaultValue={max_stay_nights ?? ''} aria-describedby="night-hint" /></label>
        <p id="night-hint">Leave blank for an unlimited stay.</p>
        <button disabled={mutation.isPending || Boolean(selection)}>Save settings</button>
      </form>
    </section>
    {mutation.isError && <p role="alert">{mutation.error.message}</p>}
    <p role="status">{mutation.isPending ? 'Saving…' : feedback}</p>
  </div>
}
