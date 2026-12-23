import { useSyncExternalStore } from "react";

const KEY = "pulseapi-theme";
const listeners = new Set();

const getTheme = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const setTheme = (theme) => {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "light" ? "#f7f7f8" : "#0f1011");
  try {
    localStorage.setItem(KEY, theme);
  } catch { /* storage blocked: the choice lasts until reload */ }
  listeners.forEach((listener) => listener());
};

export const useTheme = () => useSyncExternalStore(subscribe, getTheme);
