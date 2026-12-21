import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { FoundationPage } from './pages/FoundationPage'
import { AccountPage } from './pages/AccountPage'
import { AccountAccessProvider, useAccountAccess } from './lib/useAccountAccess'
import { RoleGate } from './pages/RoleGate'
import { GuestPage } from './pages/GuestPage'
import './styles/index.css'
import './styles/redesign.css'

const client = new QueryClient()
const Marketplace = lazy(()=>import('./pages/Marketplace'))
const HotelPage = lazy(()=>import('./pages/HotelPage'))

function Home() {
  const {role}=useAccountAccess()
  return role==='owner'?<AccountPage view="portfolio"/>:<Suspense fallback={<p role="status">Loading Atithi…</p>}><Marketplace/></Suspense>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Toaster position="top-right" closeButton visibleToasts={3} toastOptions={{
          style: { background: '#fffaf1', color: '#123a28', border: '1px solid #c9c4b3', fontFamily: "'Source Sans 3', system-ui, sans-serif" },
        }} />
        <AccountAccessProvider><RoleGate><Routes>
          <Route path="/" element={<Home/>} />
          <Route path="/search" element={<Suspense fallback={<p role="status">Loading search…</p>}><Marketplace results /></Suspense>} />
          <Route path="/hotels/:slug" element={<Suspense fallback={<p role="status">Loading hotel…</p>}><HotelPage /></Suspense>} />
          <Route path="/moi-achhin" element={<GuestPage view="home" />} />
          <Route path="/rooms" element={<GuestPage view="rooms" />} />
          <Route path="/property" element={<GuestPage view="property" />} />
          <Route path="/development" element={<FoundationPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/partner" element={<AccountPage view="team" />} />
          <Route path="/partner/:propertyId/calendar" element={<AccountPage view="calendar" />} />
          <Route path="/partner/:propertyId/front-desk" element={<AccountPage view="desk" />} />
          <Route path="/partner/:propertyId/rates" element={<AccountPage view="rates" />} />
          <Route path="/partner/:propertyId/inventory" element={<AccountPage view="property_inventory" />} />
          <Route path="/partner/:propertyId/dashboard" element={<AccountPage view="dashboard" />} />
          <Route path="/admin" element={<AccountPage view="platform" />} />
          <Route path="/partner/:propertyId/reports" element={<AccountPage view="reports" />} />
          <Route path="/partner/register" element={<AccountPage view="registration" />} />
          <Route path="/partner/:propertyId/registration" element={<AccountPage view="registration" />} />
          <Route path="/partner/:propertyId/team" element={<AccountPage view="team" />} />
          <Route path="/account/inventory" element={<AccountPage view="inventory" />} />
          <Route path="/account/bookings" element={<AccountPage view="bookings" />} />
          <Route path="/ask" element={<AccountPage view="ask" />} />
          <Route path="/account/messages" element={<AccountPage view="messages" />} />
          <Route path="/account/invitation" element={<AccountPage view="invitation" />} />
          <Route path="/account/alerts" element={<AccountPage view="alerts" />} />
          <Route path="/partner/:propertyId/inquiries" element={<AccountPage view="messages" />} />
          <Route path="/partner/:propertyId/notifications" element={<AccountPage view="alerts" />} />
          <Route path="/inquiry" element={<AccountPage view="inquiry" />} />
          <Route path="/account/inquiries" element={<AccountPage view="mine" />} />
          <Route path="/account/owner-inquiries" element={<AccountPage view="owner_inquiries" />} />
          <Route path="/account/notifications" element={<Navigate to="/account/alerts" replace />} />
          <Route path="/account/notifications/history" element={<Navigate to="/account/alerts?history=1" replace />} />
          <Route path="/checkout" element={<AccountPage view="checkout" />} />
          <Route path="/reserve" element={<AccountPage view="reserve" />} />
          <Route path="*" element={<main><h1>Page unavailable</h1><Link to="/">Return to Atithi</Link></main>} />
        </Routes></RoleGate></AccountAccessProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
