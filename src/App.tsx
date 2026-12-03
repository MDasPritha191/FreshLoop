import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from './components/auth/ProtectedRoute'
import { Layout } from './components/layout/Layout'
import { AuthProvider } from './context/AuthContext'
import { CartProvider } from './context/CartContext'
import { ToastProvider } from './context/ToastContext'
import { AdminDashboardPage } from './pages/AdminDashboardPage'
import { AuthPage } from './pages/AuthPage'
import { CustomerDashboardPage } from './pages/CustomerDashboardPage'
import { DiscountDealDetailPage } from './pages/DiscountDealDetailPage'
import { DonationOfferDetailPage } from './pages/DonationOfferDetailPage'
import { HomePage } from './pages/HomePage'
import { OrdersPage } from './pages/OrdersPage'
import { RedistributionPage } from './pages/RedistributionPage'
import { ReviewsPage } from './pages/ReviewsPage'
import { ShopDashboardPage } from './pages/ShopDashboardPage'
import { StagePlaceholderPage } from './pages/StagePlaceholderPage'
import { StoreProfilePage } from './pages/StoreProfilePage'
import { StoresPage } from './pages/StoresPage'

/**
 * Root FreshLoop application router wrapped in Auth, Cart, and Toast providers.
 */
export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <CartProvider>
          <BrowserRouter>
            <Layout>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/auth" element={<AuthPage />} />
                <Route path="/login" element={<AuthPage initialMode="signin" />} />
                <Route path="/signup" element={<AuthPage initialMode="signup" />} />
                <Route path="/marketplace" element={<CustomerDashboardPage />} />
                <Route path="/marketplace/deal/:listingId" element={<DiscountDealDetailPage />} />
                <Route path="/stores" element={<StoresPage />} />
                <Route path="/stores/:shopId" element={<StoreProfilePage />} />
                <Route path="/orders" element={<OrdersPage />} />
                <Route path="/reviews" element={<ReviewsPage />} />
                <Route path="/redistribution" element={<RedistributionPage />} />
                <Route path="/food-bank" element={<RedistributionPage />} />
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
                      <AdminDashboardPage />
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
                      plannedItems={['Use the navigation bar or return to the FreshLoop homepage.']}
                    />
                  }
                />
              </Routes>
            </Layout>
          </BrowserRouter>
        </CartProvider>
      </ToastProvider>
    </AuthProvider>
  )
}
