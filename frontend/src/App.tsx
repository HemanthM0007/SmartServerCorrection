import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

import { AuthProvider, useAuth } from "./context/AuthContext";
import { AppProvider } from "./context/AppContext";
import { DashboardLayout } from "./layouts/DashboardLayout";
import { OverviewPage } from "./pages/OverviewPage";
import { InfrastructurePage } from "./pages/InfrastructurePage";
import { LiveMonitoringPage } from "./pages/LiveMonitoringPage";
import { AIInsightsPage } from "./pages/AIInsightsPage";
import { IncidentsPage } from "./pages/IncidentsPage";
import { AutomationPage } from "./pages/AutomationPage";
import { DeploymentsPage } from "./pages/DeploymentsPage";
import { ServerInventoryPage } from "./pages/ServerInventoryPage";
import { ServerDetailPage } from "./pages/ServerDetailPage";
import { LogsPage } from "./pages/LogsPage";
import { ReportsPage } from "./pages/ReportsPage";
import { SettingsPage } from "./pages/SettingsPage";

const AppRoutes: React.FC = () => {
  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#080B14] flex items-center justify-center text-sm text-[#94A3B8]">
        Loading AutoHeal Control Center...
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<DashboardLayout />}>
        <Route index element={<OverviewPage />} />
        <Route path="infrastructure" element={<InfrastructurePage />} />
        <Route path="monitoring" element={<LiveMonitoringPage />} />
        <Route path="insights" element={<AIInsightsPage />} />
        <Route path="incidents" element={<IncidentsPage />} />
        <Route path="automation" element={<AutomationPage />} />
        <Route path="deployments" element={<DeploymentsPage />} />
        <Route path="inventory" element={<ServerInventoryPage />} />
        <Route path="inventory/:id" element={<ServerDetailPage />} />
        <Route path="logs" element={<LogsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <AppProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
        <ToastContainer
          position="bottom-right"
          theme="dark"
          autoClose={4000}
          toastStyle={{ background: "#0D1220", border: "1px solid rgba(255,255,255,0.12)" }}
        />
      </AppProvider>
    </AuthProvider>
  );
};

export default App;
