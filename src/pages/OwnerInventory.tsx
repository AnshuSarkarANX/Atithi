import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ownerInventory, mealCategories, type MealCategory, type InventoryChange, type Room, type Meal, type RoomCategory } from '@/api/inventory'

type ItemSelection = { kind: 'room'; item?: Room } | { kind: 'meal'; item?: Meal }
type Selection = ItemSelection | { kind: 'category'; item?: RoomCategory }
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })

function EditButton({ id, label, kind, selection, busy, onClick }: {
  id: string; label: string; kind: Selection['kind']; selection: Selection | null; busy: boolean; onClick: () => void
}) {
  const [tooltipOpen, setTooltipOpen] = useState(false)
  const controlRef = useRef<HTMLSpanElement>(null)
  const editing = selection?.kind === kind && selection.item ? selection : null
  const helpId = `inventory-edit-help-${kind}-${id}`
  const message = `Finish editing ${editing?.item?.id === id ? 'this' : 'the other'} ${kind} first.`
  useEffect(() => {
    if (!tooltipOpen) return
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !controlRef.current?.contains(event.target)) setTooltipOpen(false)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setTooltipOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [tooltipOpen])
  return <span className="inventory-edit-control" ref={controlRef}>
    <button type="button" disabled={busy} aria-disabled={Boolean(editing) || busy} aria-label={label}
      aria-describedby={editing && tooltipOpen ? helpId : undefined} onBlur={() => setTooltipOpen(false)}
      onClick={() => editing ? setTooltipOpen(!tooltipOpen) : onClick()}>Edit</button>
    {editing && tooltipOpen && <span className="inventory-edit-tooltip" role="tooltip" id={helpId}>{message}</span>}
  </span>
}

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
      name: String(fields.get('name')),
      active: kind === 'meal' ? fields.get('availability') === 'available' : fields.has('active'),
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
      <label>Name<input name="name" required pattern=".*\S.*" defaultValue={item?.name} autoFocus={Boolean(item)} /></label>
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
      {kind === 'meal' ? <label>Availability
        <select name="availability" defaultValue={item?.active === false ? 'unavailable' : 'available'}>
          <option value="available">Available</option>
          <option value="unavailable">Unavailable</option>
        </select>
      </label> : <label><input name="active" type="checkbox" defaultChecked={item?.active ?? true} /> Active</label>}
      <button type="submit">Save {kind}</button> <button className="secondary-button" type="button" onClick={cancel}>Cancel</button>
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
    <label>Category name<input name="name" required maxLength={100} pattern=".*\S.*" defaultValue={item?.name} autoFocus={Boolean(item)} /></label>
    <label><input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} /> Allow advance booking online</label>
    <label>Advance percentage<input type="number" min="0" max="100" step="0.01" required={enabled} disabled={!enabled}
      value={percent} onChange={event => setPercent(event.target.value)} aria-describedby="advance-help" /></label>
    <p id="advance-help">Share of the total room and meal price due upfront for this category.</p>
    <button type="submit">Save category</button> <button className="secondary-button" type="button" onClick={cancel}>Cancel</button>
  </fieldset></form>
}

export function OwnerInventory({ session }: { session: Session }) {
  const [params] = useSearchParams()
  const requestedSection = params.get('section')
  const section = ['rooms', 'meals', 'categories'].includes(requestedSection ?? '') ? requestedSection : null
  const cache = useQueryClient()
  const queryKey = ['owner-inventory', session.user.id]
  const [roomSelection, selectRoom] = useState<Extract<ItemSelection, { kind: 'room' }> | null>(null)
  const [mealSelection, selectMeal] = useState<Extract<ItemSelection, { kind: 'meal' }> | null>(null)
  const [categorySelection, selectCategory] = useState<Extract<Selection, { kind: 'category' }> | null>(null)
  const query = useQuery({
    queryKey, queryFn: () => ownerInventory(session.access_token), retry: false, gcTime: 0,
  })
  const mutation = useMutation({
    mutationFn: (change: InventoryChange) => ownerInventory(session.access_token, change),
    onSuccess: (inventory, change) => {
      cache.setQueryData(queryKey, inventory)
      void cache.invalidateQueries({ queryKey: ['foundation-status'] })
      void cache.invalidateQueries({ queryKey: ['availability'] })
      if (change.kind === 'room') selectRoom(null)
      if (change.kind === 'meal') selectMeal(null)
      if (change.kind === 'category') selectCategory(null)
      const label = change.kind === 'category' ? 'Category' : change.kind === 'room' ? 'Room' : 'Meal'
      toast.success(`${label} ${change.id ? 'updated' : 'added'}.`)
    },
  })
  function editItem(kind: ItemSelection['kind'], next: ItemSelection | null) {
    mutation.reset()
    if (kind === 'room') selectRoom(next?.kind === 'room' ? next : null)
    else selectMeal(next?.kind === 'meal' ? next : null)
  }
  function editCategory(next: Extract<Selection, { kind: 'category' }> | null) {
    mutation.reset()
    selectCategory(next)
  }
  function save(change: InventoryChange) {
    mutation.mutate(change)
  }
  if (query.isPending) return <p role="status">Loading inventory…</p>
  if (query.isError) return <div><p role="alert">{query.error.message}</p>
    <button onClick={() => void query.refetch()} disabled={query.isFetching}>Retry inventory</button></div>
  const { rooms, meals, categories } = query.data
  function catalogue(kind: ItemSelection['kind']) {
    const isRoom = kind === 'room'
    const items = isRoom ? rooms : meals
    const selection = isRoom ? roomSelection : mealSelection
    return <section aria-label={isRoom ? 'Rooms' : 'Meals'} hidden={section !== null && section !== (isRoom ? 'rooms' : 'meals')}>
      <h2>{isRoom ? 'Rooms' : 'Meal options'}</h2>
      {!items.length && <p>{isRoom ? 'No rooms yet.' : 'No meals yet.'}</p>}
      <ul>{items.map(item => <li className="inventory-item" key={item.id}>
        <div className="inventory-item-row"><div><strong>{item.name}</strong><p>{item.code} · {'capacity' in item ? (item.active ? 'Active' : 'Inactive') : (item.active ? 'Available' : 'Unavailable')} · {'capacity' in item
          ? `${categories.find(category => category.id === item.category_id)?.name} · ${item.capacity} guests · ${rupees.format(item.nightly_rate_inr)} per night`
          : `${item.category ?? 'Category needed'} · ${rupees.format(item.price_per_serving_inr)} per serving`}</p></div>
        {selection?.item?.id !== item.id && <EditButton key={selection?.item?.id ?? 'none'} id={item.id} label={'Edit ' + item.name} kind={kind} selection={selection} busy={mutation.isPending}
          onClick={() => editItem(kind, 'capacity' in item ? { kind: 'room', item } : { kind: 'meal', item })} />}</div>
        {selection?.item?.id === item.id && <ItemForm key={selection.item.id}
          selection={selection} categories={categories} busy={mutation.isPending} save={save} cancel={() => editItem(kind, null)} />}
      </li>)}</ul>
      {selection?.kind === kind && !selection.item
        ? <ItemForm key="new" selection={selection} categories={categories} busy={mutation.isPending}
            save={save} cancel={() => editItem(kind, null)} />
        : selection?.kind !== kind && <button disabled={mutation.isPending} onClick={() => editItem(kind, { kind })}>Add {kind}</button>}
    </section>
  }
  return <div className="inventory-editor">
    <section aria-label="Room categories" hidden={section !== null && section !== 'categories'}><h2>Room categories</h2>
      <ul>{categories.map(category => <li className="inventory-item" key={category.id}>
        <div className="inventory-item-row"><div><strong>{category.name}</strong><p>{category.advance_booking_enabled
          ? `Online booking · ${category.advance_percent}% advance` : 'Online booking off'}</p></div>
        {categorySelection?.item?.id !== category.id && <EditButton key={categorySelection?.item?.id ?? 'none'} id={category.id} label={'Edit category ' + category.name} kind="category" selection={categorySelection}
          busy={mutation.isPending} onClick={() => editCategory({ kind: 'category', item: category })} />}</div>
        {categorySelection?.item?.id === category.id && <CategoryForm key={category.id} item={categorySelection.item}
          busy={mutation.isPending} save={save} cancel={() => editCategory(null)} />}
      </li>)}</ul>
      {categorySelection && !categorySelection.item
        ? <CategoryForm key="new" busy={mutation.isPending} save={save} cancel={() => editCategory(null)} />
        : !categorySelection && <button disabled={mutation.isPending} onClick={() => editCategory({ kind: 'category' })}>Add category</button>}
    </section>
    {catalogue('room')}
    {catalogue('meal')}
    {mutation.isError && <p role="alert">{mutation.error.message}</p>}
    {mutation.isPending && <p role="status">Saving…</p>}
  </div>
}
