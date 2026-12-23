import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import API, { errorMessage } from "../services/api";

/**
 * Loads `path` and reloads when it changes. Pass null to wait.
 * `refreshMs` polls while the tab is visible; a failed poll keeps the data already shown.
 */
function useApi(path, { refreshMs } = {}) {
  const [state, setState] = useState({ path: null, data: null, error: "" });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((current) => current + 1), []);

  useEffect(() => {
    if (!path) return undefined;
    const controller = new AbortController();
    API.get(path, { signal: controller.signal })
      .then((response) => setState({ path, data: response.data, error: "" }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        setState((current) => ({ path, data: current.path === path ? current.data : null, error: errorMessage(error) }));
      });
    return () => controller.abort();
  }, [path, version]);

  useEffect(() => {
    if (!refreshMs) return undefined;
    const timer = setInterval(() => { if (!document.hidden) reload(); }, refreshMs);
    return () => clearInterval(timer);
  }, [refreshMs, reload]);

  const setData = useCallback((data) => setState((current) => ({ ...current, data, error: "" })), []);
  const isCurrent = state.path === path;
  return {
    data: isCurrent ? state.data : null,
    error: isCurrent ? state.error : "",
    loading: Boolean(path) && !isCurrent,
    reload,
    setData,
  };
}

export default useApi;
