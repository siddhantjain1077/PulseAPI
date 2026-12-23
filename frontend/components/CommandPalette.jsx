import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Globe, Plus, Upload } from "lucide-react";
import useApi from "../hooks/useApi";
import { Dialog } from "./ui";

function CommandPalette({ pages, onClose }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const { data: endpoints } = useApi("/endpoints");
  const { data: incidents } = useApi("/endpoints/incidents");

  const results = useMemo(() => {
    const text = query.trim().toLowerCase();
    const all = [
      ...pages.map(({ label, to, icon }) => ({ label, to, icon, kind: "Page" })),
      { label: "Add endpoint", to: "/add-endpoint", icon: Plus, kind: "Action" },
      { label: "Import endpoints", to: "/bulk-import", icon: Upload, kind: "Action" },
      ...(endpoints || []).map((item) => ({ label: item.name, search: item.url, to: `/endpoint/${item.id}`, icon: Globe, kind: "Endpoint" })),
      ...(incidents || []).slice(0, 200).map((item) => ({ label: item.title, search: item.error_message, to: `/incidents/${item.id}`, icon: AlertTriangle, kind: `Incident ${item.id}` })),
    ];
    if (!text) return all.filter((item) => !item.kind.startsWith("Incident")).slice(0, 14);
    return all.filter((item) => `${item.label} ${item.search || ""} ${item.kind}`.toLowerCase().includes(text)).slice(0, 14);
  }, [query, pages, endpoints, incidents]);

  const active = Math.min(selected, results.length - 1);
  const open = (item) => { onClose(); navigate(item.to); };
  const handleKey = (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && results.length) {
      event.preventDefault();
      setSelected((active + step + results.length) % results.length);
    } else if (event.key === "Enter" && results[active]) {
      event.preventDefault();
      open(results[active]);
    }
  };

  return (
    <Dialog onClose={onClose} label="Search" className="dialog palette">
      <input
        className="palette-input" autoFocus value={query} placeholder="Search endpoints, incidents and pages" aria-label="Search"
        role="combobox" aria-expanded="true" aria-controls="palette-results" aria-activedescendant={results.length ? `result-${active}` : undefined}
        onChange={(event) => { setQuery(event.target.value); setSelected(0); }} onKeyDown={handleKey}
      />
      <ul className="palette-list" id="palette-results" role="listbox" aria-label="Results">
        {results.map((item, index) => (
          <li key={item.to + item.label} id={`result-${index}`} role="option" aria-selected={index === active} ref={(node) => { if (index === active) node?.scrollIntoView?.({ block: "nearest" }); }} onMouseMove={() => setSelected(index)} onClick={() => open(item)}>
            <item.icon size={16} aria-hidden /><span className="truncate">{item.label}</span><span>{item.kind}</span>
          </li>
        ))}
      </ul>
      {!results.length && <div className="empty"><p>Nothing matches "{query}".</p></div>}
    </Dialog>
  );
}

export default CommandPalette;
