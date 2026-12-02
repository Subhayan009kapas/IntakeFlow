import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import ClientLayout from "./components/ClientLayout";
import StaffLayout from "./components/StaffLayout";
import AcceptInvite from "./pages/AcceptInvite";
import ForgotPassword from "./pages/ForgotPassword";
import Login from "./pages/Login";
import Register from "./pages/Register";
import ResetPassword from "./pages/ResetPassword";
import Settings from "./pages/Settings";
import MyRequests from "./pages/client/MyRequests";
import RequestDetail from "./pages/client/RequestDetail";
import Activity from "./pages/staff/Activity";
import Clients from "./pages/staff/Clients";
import Dashboard from "./pages/staff/Dashboard";
import Requests from "./pages/staff/Requests";
import Team from "./pages/staff/Team";
import Templates from "./pages/staff/Templates";

function StaffRoute() {
  const { user, loading } = useAuth();
  if (loading) return <p className="empty">Loading…</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "owner" && user.role !== "staff") {
    return <Navigate to="/client" replace />;
  }
  return <StaffLayout />;
}

function ClientRoute() {
  const { user, loading } = useAuth();
  if (loading) return <p className="empty">Loading…</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "client") return <Navigate to="/staff" replace />;
  return <ClientLayout />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/accept-invite" element={<AcceptInvite />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/client" element={<ClientRoute />}>
            <Route index element={<MyRequests />} />
            <Route path="requests/:requestId" element={<RequestDetail />} />
            <Route path="settings" element={<Settings />} />
            <Route path="password" element={<Navigate to="/client/settings" replace />} />
          </Route>
          <Route path="/staff" element={<StaffRoute />}>
            <Route index element={<Dashboard />} />
            <Route path="clients" element={<Clients />} />
            <Route path="templates" element={<Templates />} />
            <Route path="requests" element={<Requests />} />
            <Route path="activity" element={<Activity />} />
            <Route path="team" element={<Team />} />
            <Route path="settings" element={<Settings />} />
            <Route path="password" element={<Navigate to="/staff/settings" replace />} />
          </Route>
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
