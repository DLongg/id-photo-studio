import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ToastProvider } from './components/Toast';
import { CreateOrderPage } from './pages/CreateOrderPage';
import { TrackOrderLookupPage } from './pages/TrackOrderLookupPage';
import { OrderDetailPage } from './pages/OrderDetailPage';

// Lazy-load staff/admin modules to keep customer initial bundle lean
const AdminLoginPage = lazy(() =>
  import('./pages/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminOrderReviewPage = lazy(() =>
  import('./pages/AdminOrderReviewPage').then((m) => ({ default: m.AdminOrderReviewPage }))
);
const AdminSettingsPage = lazy(() =>
  import('./pages/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage }))
);

function RouteFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#FAF9F6]">
      <Loader2 className="h-7 w-7 animate-spin text-[#0D7A6F]" />
    </div>
  );
}

export function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            {/* Customer routes */}
            <Route path="/" element={<CreateOrderPage />} />
            <Route path="/track" element={<TrackOrderLookupPage />} />
            <Route path="/orders/:code" element={<OrderDetailPage />} />

            {/* Staff / Admin routes */}
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/orders/:id" element={<AdminOrderReviewPage />} />
            <Route path="/admin/settings" element={<AdminSettingsPage />} />

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ToastProvider>
  );
}
