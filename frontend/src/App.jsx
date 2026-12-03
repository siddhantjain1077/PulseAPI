import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

const Login = lazy(() => import("../pages/Login"));
const Register = lazy(() => import("../pages/Register"));
const Dashboard = lazy(() => import("../pages/Dashboard"));
const AddEndpoint = lazy(() => import("../pages/AddEndpoint"));
const BulkImport = lazy(() => import("../pages/BulkImport"));
const Incidents = lazy(() => import("../pages/Incidents"));
const PublicStatus = lazy(() => import("../pages/PublicStatus"));
const EndpointDetails = lazy(() => import("../pages/EndpointDetails"));
const MonitoringLogs = lazy(() => import("../pages/MonitoringLogs"));
const Settings = lazy(() => import("../pages/Settings"));

function ProtectedRoute({ children }) {
  const token = localStorage.getItem("token");

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

function PublicRoute({ children }) {
  const token = localStorage.getItem("token");

  if (token) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}

function App() {
  const token = localStorage.getItem("token");

  return (
    <Suspense fallback={<div className="loading-line">Loading PulseAPI…</div>}>
    <Routes>
      <Route
        path="/"
        element={
          token ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />

      <Route
        path="/login"
        element={
          <PublicRoute>
            <Login />
          </PublicRoute>
        }
      />

      <Route
        path="/register"
        element={
          <PublicRoute>
            <Register />
          </PublicRoute>
        }
      />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <Dashboard />
          </ProtectedRoute>
        }
      />

      <Route
        path="/add-endpoint"
        element={
          <ProtectedRoute>
            <AddEndpoint />
          </ProtectedRoute>
        }
      />

      <Route
        path="/bulk-import"
        element={
          <ProtectedRoute>
            <BulkImport />
          </ProtectedRoute>
        }
      />

      <Route
        path="/incidents"
        element={
          <ProtectedRoute>
            <Incidents />
          </ProtectedRoute>
        }
      />

      <Route
        path="/logs"
        element={
          <ProtectedRoute>
            <MonitoringLogs />
          </ProtectedRoute>
        }
      />

      <Route
        path="/settings"
        element={
          <ProtectedRoute>
            <Settings />
          </ProtectedRoute>
        }
      />

      <Route
        path="/endpoint/:id"
        element={
          <ProtectedRoute>
            <EndpointDetails />
          </ProtectedRoute>
        }
      />

      <Route
        path="/endpoint/:id/edit"
        element={
          <ProtectedRoute>
            <AddEndpoint />
          </ProtectedRoute>
        }
      />

      <Route path="/status/:userId" element={<PublicStatus />} />

      <Route
        path="*"
        element={
          token ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
    </Routes>
    </Suspense>
  );
}

export default App;