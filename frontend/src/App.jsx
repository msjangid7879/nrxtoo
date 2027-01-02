import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { PlatformAdminRoute } from './components/PlatformAdminRoute';
import { RouteErrorBoundary } from './components/RouteErrorBoundary.jsx';

// Public Landing & Product Detail Pages
import { HomePage } from './modules/public/HomePage';
import { ProductDetailPage } from './modules/public/ProductDetailPage';
import { PublicStorefrontPage } from './modules/public/PublicStorefrontPage';
import { CustomerAccountPage } from './modules/public/CustomerAccountPage.jsx';
import { PublicCataloguePage } from './modules/public/PublicCataloguePage.jsx';
import { PrivacyPolicyPage } from './modules/public/PrivacyPolicyPage.jsx';
import { TermsOfServicePage } from './modules/public/TermsOfServicePage.jsx';
import { FamilyPortalPage } from './modules/family/FamilyPortalPage.jsx';
import { SuperAdminPage } from './modules/superAdmin/SuperAdminPage.jsx';
import { ChatsModulePage } from './modules/chats/ChatsModulePage.jsx';
import { ProductionModulePage } from './modules/production/ProductionModulePage.jsx';
import { FilesModulePage } from './modules/files/FilesModulePage.jsx';
import { OutsourceModulePage } from './modules/outsource/OutsourceModulePage.jsx';
import { OutsourceLoginPage } from './modules/outsource/OutsourceLoginPage.jsx';
import { OutsourceRegisterPage } from './modules/outsource/OutsourceRegisterPage.jsx';
import { OutsourcePartnerDashboardPage } from './modules/outsource/OutsourcePartnerDashboardPage.jsx';
import { VendorModulePage } from './modules/vendor/VendorModulePage.jsx';
import { VendorLoginPage } from './modules/vendor/VendorLoginPage.jsx';
import { VendorRegisterPage } from './modules/vendor/VendorRegisterPage.jsx';
import { VendorDashboardPage } from './modules/vendor/VendorDashboardPage.jsx';

const LegacyNpdDetailRedirect = () => {
  const { id } = useParams();
  const target = id
    ? `/inventory?tab=DESIGN_MASTER&subtab=PIPELINE&req=${encodeURIComponent(id)}`
    : '/inventory?tab=DESIGN_MASTER&subtab=PIPELINE';
  return <Navigate to={target} replace />;
};

// Auth Pages
import { LoginPage } from './modules/auth/LoginPage';
import { SignupPage } from './modules/auth/SignupPage';
import { PlatformAdminLoginPage } from './modules/auth/PlatformAdminLoginPage';

// Suite Workspace & App Launcher
import { MasterDashboardPage } from './modules/dashboard/MasterDashboardPage';
import { LauncherHubPage } from './modules/launcher/LauncherHubPage';
import { PlatformAdminDashboard } from './modules/platformAdmin/PlatformAdminDashboard';
import { InventoryDashboard } from './modules/inventory/InventoryDashboard';
import { SkuBomFullPage } from './modules/inventory/SkuBomFullPage';
import { AdminPanelPage } from './modules/admin/AdminPanelPage';
import { HrModulePage } from './modules/hr/HrModulePage';
import { ClientsModulePage } from './modules/clients/ClientsModulePage';
import { AccountingModulePage } from './modules/accounting/AccountingModulePage';
import { EcommerceModulePage } from './modules/ecommerce/EcommerceModulePage';
import { FmsModulePage } from './modules/fms/FmsModulePage';

export const App = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <RouteErrorBoundary>
          <Routes>
          {/* Public Home / Landing Page */}
          <Route path="/" element={<HomePage />} />
          <Route path="/products" element={<HomePage scrollTo="products" />} />
          <Route path="/products/:moduleSlug" element={<ProductDetailPage />} />
          <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
          <Route path="/privacy" element={<Navigate to="/privacy-policy" replace />} />
          <Route path="/terms-of-service" element={<TermsOfServicePage />} />
          <Route path="/terms" element={<Navigate to="/terms-of-service" replace />} />
          <Route path="/shop/:slug" element={<PublicStorefrontPage />} />
        <Route path="/shop/:slug/account" element={<CustomerAccountPage />} />
        <Route path="/shop/:slug/product/:itemId" element={<PublicStorefrontPage />} />
        <Route path="/shop/:slug/catalogue/:token" element={<PublicCataloguePage />} />
        <Route path="/catalogue/:token" element={<PublicCataloguePage />} />
        <Route path="/family" element={<FamilyPortalPage />} />
        <Route path="/super-admin" element={<SuperAdminPage />} />
        <Route path="/chats" element={<ChatsModulePage />} />
        <Route path="/production" element={<ProductionModulePage />} />
        <Route path="/outsource/login" element={<OutsourceLoginPage />} />
        <Route path="/outsource/register" element={<OutsourceRegisterPage />} />
        <Route path="/outsource/dashboard" element={<OutsourcePartnerDashboardPage />} />
        <Route path="/vendor/login" element={<VendorLoginPage />} />
        <Route path="/vendor/register" element={<VendorRegisterPage />} />
        <Route path="/vendor/dashboard" element={<VendorDashboardPage />} />

          {/* Public Auth Routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/platform-admin/login" element={<PlatformAdminLoginPage />} />

          {/* Platform Super Admin Console (Strictly isolated from shop operations) */}
          <Route
            path="/platform-admin"
            element={
              <PlatformAdminRoute>
                <PlatformAdminDashboard />
              </PlatformAdminRoute>
            }
          />

          {/* Master Dashboard (Default post-login workspace) */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <MasterDashboardPage />
              </ProtectedRoute>
            }
          />

          {/* App Launcher Hub */}
          <Route
            path="/launcher"
            element={
              <ProtectedRoute>
                <LauncherHubPage />
              </ProtectedRoute>
            }
          />

          {/* Module 1: Shop & Inventory */}
          <Route
            path="/inventory"
            element={
              <ProtectedRoute requiredModule="inventory">
                <InventoryDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inventory/sku/new"
            element={
              <ProtectedRoute requiredModule="inventory">
                <SkuBomFullPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inventory/sku/:id/edit"
            element={
              <ProtectedRoute requiredModule="inventory">
                <SkuBomFullPage />
              </ProtectedRoute>
            }
          />

          {/* Module 2: Admin Panel (Users, Roles, Permissions & Module Settings) */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute
                requiredModule="admin"
                allowedRoles={['ADMIN']}
                requiredPermission="admin:manage"
              >
                <AdminPanelPage />
              </ProtectedRoute>
            }
          />

          {/* Module 3: HR Management (Senior vs Junior HR, Attendance, Salary, Leave & Gatepass) */}
          <Route
            path="/hr"
            element={
              <ProtectedRoute
                requiredModule="hr"
                allowedRoles={['ADMIN', 'SENIOR_HR', 'JUNIOR_HR']}
                requiredPermission="hr:view"
              >
                <HrModulePage />
              </ProtectedRoute>
            }
          />

          {/* Module 4: Client & Catalogue Portal */}
          <Route
            path="/clients"
            element={
              <ProtectedRoute requiredModule="clients">
                <ClientsModulePage />
              </ProtectedRoute>
            }
          />

          {/* Module 5: Accounting & Billing */}
          <Route
            path="/accounting"
            element={
              <ProtectedRoute requiredModule="accounting">
                <AccountingModulePage />
              </ProtectedRoute>
            }
          />

          {/* Module 6: Online Shop & E-Commerce */}
          <Route
            path="/ecommerce"
            element={
              <ProtectedRoute requiredModule="ecommerce">
                <EcommerceModulePage />
              </ProtectedRoute>
            }
          />

          {/* Module 7: Flow Chart Management (FMS) */}
          <Route
            path="/fms"
            element={
              <ProtectedRoute requiredModule="fms">
                <FmsModulePage />
              </ProtectedRoute>
            }
          />

          {/* Module 8: Files & Media */}
          <Route
            path="/files"
            element={
              <ProtectedRoute requiredModule="files">
                <FilesModulePage />
              </ProtectedRoute>
            }
          />

          {/* Module 9: Outsource */}
          <Route
            path="/outsource"
            element={
              <ProtectedRoute requiredModule="outsource">
                <OutsourceModulePage />
              </ProtectedRoute>
            }
          />

          {/* Module 10: Vendor */}
          <Route
            path="/vendor"
            element={
              <ProtectedRoute requiredModule="vendor">
                <VendorModulePage />
              </ProtectedRoute>
            }
          />

          {/* Legacy Manufacturing & NPD routes redirect to Design Master -> Pipeline */}
          <Route
            path="/manufacturing/npd"
            element={<Navigate to="/inventory?tab=DESIGN_MASTER&subtab=PIPELINE" replace />}
          />
          <Route path="/manufacturing/npd/:id" element={<LegacyNpdDetailRedirect />} />

          {/* Catch-all redirect to Home */}
          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </RouteErrorBoundary>
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;
