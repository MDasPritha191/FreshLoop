import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from './components/auth/ProtectedRoute'
import { Layout } from './components/layout/Layout'
import { AuthProvider } from './context/AuthContext'
import { AdminPage } from './pages/AdminPage'
import { AuthPage } from './pages/AuthPage'
import { CustomerDashboardPage } from './pages/CustomerDashboardPage'
import { DonationOfferDetailPage } from './pages/DonationOfferDetailPage'
import { HomePage } from './pages/HomePage'
import { RedistributionPage } from './pages/RedistributionPage'
import { ShopDashboardPage } from './pages/ShopDashboardPage'
import { StagePlaceholderPage } from './pages/StagePlaceholderPage'

/**
 * Root FreshLoop application router wrapped in AuthProvider.
 */
export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/marketplace" element={<CustomerDashboardPage />} />
            <Route path="/redistribution" element={<RedistributionPage />} />
            <Route
              path="/redistribution/offer/:offerId"
              element={
                <ProtectedRoute allowedRoles={['food_bank']}>
                  <DonationOfferDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/shop"
              element={
                <ProtectedRoute allowedRoles={['shopkeeper']}>
                  <ShopDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="*"
              element={
                <StagePlaceholderPage
                  title="Page Not Found"
                  stageLabel="404 Route"
                  summary="The route you visited does not exist in FreshLoop."
                  plannedItems={['Use the navigation bar or return to the FreshLoop overview.']}
                />
              }
            />
          </Routes>
        </Layout>
      </BrowserRouter>
    </AuthProvider>
  )
}
