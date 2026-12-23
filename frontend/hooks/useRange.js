import { useSearchParams } from "react-router-dom";

/** The time range lives in the URL, so a reload or a shared link keeps it. */
function useRange(fallback = "24h") {
  const [params, setParams] = useSearchParams();
  const range = ["24h", "7d", "30d"].includes(params.get("range")) ? params.get("range") : fallback;
  const setRange = (next) => setParams((current) => { current.set("range", next); return current; }, { replace: true });
  return [range, setRange];
}

export default useRange;
