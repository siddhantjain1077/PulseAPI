import { lazy, Suspense } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import AppShell from "../components/AppShell";

const Login = lazy(() => import("../pages/Login"));
const Register = lazy(() => import("../pages/Register"));
const Dashboard = lazy(() => import("../pages/Dashboard"));
const Endpoints = lazy(() => import("../pages/Endpoints"));
const AddEndpoint = lazy(() => import("../pages/AddEndpoint"));
const BulkImport = lazy(() => import("../pages/BulkImport"));
const EndpointDetails = lazy(() => import("../pages/EndpointDetails"));
const ApiKeys = lazy(() => import("../pages/ApiKeys"));
const Monitoring = lazy(() => import("../pages/Monitoring"));
const MonitoringLogs = lazy(() => import("../pages/MonitoringLogs"));
const Incidents = lazy(() => import("../pages/Incidents"));
const IncidentDetails = lazy(() => import("../pages/IncidentDetails"));
const Assistant = lazy(() => import("../pages/Assistant"));
const Reports = lazy(() => import("../pages/Reports"));
const Settings = lazy(() => import("../pages/Settings"));
const PublicStatus = lazy(() => import("../pages/PublicStatus"));

const isSignedIn = () => Boolean(localStorage.getItem("token"));
const RequireSession = () => (isSignedIn() ? <AppShell /> : <Navigate to="/login" replace />);
const SignedOutOnly = () => (isSignedIn() ? <Navigate to="/dashboard" replace /> : <Outlet />);

function App() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route element={<SignedOutOnly />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
        </Route>
        <Route element={<RequireSession />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/endpoints" element={<Endpoints />} />
          <Route path="/add-endpoint" element={<AddEndpoint />} />
          <Route path="/bulk-import" element={<BulkImport />} />
          <Route path="/endpoint/:id" element={<EndpointDetails />} />
          <Route path="/endpoint/:id/edit" element={<AddEndpoint />} />
          <Route path="/api-keys" element={<ApiKeys />} />
          <Route path="/monitoring" element={<Monitoring />} />
          <Route path="/logs" element={<MonitoringLogs />} />
          <Route path="/incidents" element={<Incidents />} />
          <Route path="/incidents/:id" element={<IncidentDetails />} />
          <Route path="/assistant" element={<Assistant />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/settings" element={<Settings />} />
        </Route>
        <Route path="/status/:userId" element={<PublicStatus />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
  );
}

export default App;
