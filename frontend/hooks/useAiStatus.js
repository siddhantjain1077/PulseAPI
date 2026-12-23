import { createContext, useContext } from "react";

/** { available, model, usedToday, dailyLimit, ... } or null while loading. Provided by AppShell. */
export const AiStatusContext = createContext(null);
const useAiStatus = () => useContext(AiStatusContext);
export default useAiStatus;
