import { useEffect, useRef, useState } from "react";

/** `trigger` receives props for the button; `children` receives a close function. */
function Popover({ trigger, children, className = "", onOpen }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => { if (!ref.current?.contains(event.target)) setOpen(false); };
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      ref.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="popover-anchor" ref={ref}>
      {trigger({ "aria-expanded": open, onClick: () => { if (!open) onOpen?.(); setOpen(!open); } })}
      {open && <div className={`popover ${className}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

export default Popover;
