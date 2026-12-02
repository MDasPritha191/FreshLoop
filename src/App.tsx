import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Layout } from './components/layout/Layout'
import { HomePage } from './pages/HomePage'
import { StagePlaceholderPage } from './pages/StagePlaceholderPage'

/**
 * Root FreshLoop application router.
 */
export default function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route
            path="/marketplace"
            element={
              <StagePlaceholderPage
                title="Smart Discount Marketplace"
                stageLabel="Scheduled for Stage 5"
                summary="Customers will browse active near-expiry grocery discounts in BDT (৳), reserve available units, and collect them from local shops."
                plannedItems={[
                  'Filter discounted items by shop area and category',
                  'Atomic reservation holds (reserved stock separated from physical stock)',
                  'Strict block on expired batches (never listed or sold)',
                ]}
              />
            }
          />
          <Route
            path="/redistribution"
            element={
              <StagePlaceholderPage
                title="Food Redistribution Portal"
                stageLabel="Scheduled for Stage 6"
                summary="Admin-verified food banks will request eligible surplus batches for community distribution and track pickup completion."
                plannedItems={[
                  'Pending -> Verified food bank registration workflow',
                  'Surplus donation requests with shopkeeper approval',
                  'Physical inventory deduction only after confirmed pickup',
                ]}
              />
            }
          />
          <Route
            path="/shop"
            element={
              <StagePlaceholderPage
                title="Shop Hal-Khata & Expiry Monitor"
                stageLabel="Scheduled for Stages 3, 4 & 7"
                summary="Shopkeepers will manage shop-owned product batches, record counter sales, adjust expiry warning thresholds, and review verified impact totals."
                plannedItems={[
                  'Shop profile & configurable expiry reminder thresholds (not food-safety guarantees)',
                  'Batch-level inventory with purchase dates, expiry dates, and physical vs. reserved stock',
                  'Direct counter sales, discount publishing, and honest impact analytics',
                ]}
              />
            }
          />
          <Route
            path="/admin"
            element={
              <StagePlaceholderPage
                title="Admin Verification & Moderation"
                stageLabel="Scheduled for Stages 2 & 6"
                summary="Platform admins will manually verify food banks, review shops, and resolve user moderation reports."
                plannedItems={[
                  'Approve or reject pending food bank applications',
                  'Review and moderate shop accounts',
                  'Inspect user-submitted quality or pickup reports',
                ]}
              />
            }
          />
          <Route
            path="/auth"
            element={
              <StagePlaceholderPage
                title="Sign In & Account Registration"
                stageLabel="Scheduled for Stage 2"
                summary="Supabase Authentication will support Shopkeeper, Customer, and Food Bank registration with Row Level Security."
                plannedItems={[
                  'Email and password authentication via Supabase Auth',
                  'Automatic Shop setup for shopkeepers & pending verification screen for food banks',
                  'Role-protected routes (Admin accounts assigned securely in database)',
                ]}
              />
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
  )
}
