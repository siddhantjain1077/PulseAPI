import axios from "axios";
import { clearSession } from "./session";

const API_BASE_URL =
  import.meta.env.VITE_API_URL?.trim() ||
  "https://pulseapi-backend-9aw7.onrender.com/api";

const API = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: { "Content-Type": "application/json" },
});

/** Pass as config for AI routes, which can think for longer than the default timeout. */
export const AI_REQUEST = { timeout: 120000 };

API.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

API.interceptors.response.use(
  (response) => response,
  (error) => {
    // A 401 from the sign-in form means a wrong password, not an expired session.
    if (error.response?.status === 401 && !error.config?.url?.startsWith("/auth/")) {
      clearSession();
      if (window.location.pathname !== "/login") window.location.assign("/login?expired=1");
    }
    return Promise.reject(error);
  }
);

export const errorMessage = (error, fallback = "Something went wrong. Try again.") => {
  if (error?.response?.data?.message) return error.response.data.message;
  if (error?.code === "ECONNABORTED") return "The server took too long to respond. Try again.";
  if (error?.request && !error.response) return "The server could not be reached. Check your connection and try again.";
  return fallback;
};

export default API;
