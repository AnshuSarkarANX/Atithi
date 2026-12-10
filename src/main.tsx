import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { FoundationPage } from './pages/FoundationPage'
import { AccountPage } from './pages/AccountPage'
import { GuestPage } from './pages/GuestPage'
import './index.css'

const client = new QueryClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<GuestPage view="home" />} />
          <Route path="/rooms" element={<GuestPage view="rooms" />} />
          <Route path="/property" element={<GuestPage view="property" />} />
          <Route path="/development" element={<FoundationPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/account/inventory" element={<AccountPage view="inventory" />} />
          <Route path="/account/bookings" element={<AccountPage view="bookings" />} />
          <Route path="/inquiry" element={<AccountPage view="inquiry" />} />
          <Route path="/account/inquiries" element={<AccountPage view="mine" />} />
          <Route path="/account/owner-inquiries" element={<AccountPage view="owner_inquiries" />} />
          <Route path="/account/notifications" element={<AccountPage view="notifications" />} />
          <Route path="/account/notifications/history" element={<AccountPage view="history" />} />
          <Route path="/reserve" element={<AccountPage view="reserve" />} />
          <Route path="*" element={<main><h1>Page unavailable</h1><Link to="/">Return to Atithi</Link></main>} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
