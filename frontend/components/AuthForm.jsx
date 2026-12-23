import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Activity } from "lucide-react";
import API, { errorMessage } from "../services/api";
import { saveSession } from "../services/session";
import { Alert, Spinner } from "./ui";

/** fields: [{ name, label, ...inputProps }] */
function AuthForm({ title, description, notice, path, fields, submitLabel, children }) {
  const navigate = useNavigate();
  const [form, setForm] = useState(() => Object.fromEntries(fields.map(({ name }) => [name, ""])));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = `${title} · PulseAPI`; }, [title]);
  const submit = async (event) => {
    event.preventDefault();
    setMessage("");
    setBusy(true);
    try {
      saveSession((await API.post(path, form)).data);
      navigate("/dashboard", { replace: true });
    } catch (error) {
      setMessage(errorMessage(error));
      setBusy(false);
    }
  };
  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="brand"><Activity size={22} aria-hidden />PulseAPI</div>
        <h1>{title}</h1>
        <p>{description}</p>
        <form onSubmit={submit}>
          {notice && !message && <Alert tone="info">{notice}</Alert>}
          {fields.map(({ name, label, hint, ...props }) => (
            <div className="field" key={name}><label htmlFor={name}>{label}</label><input className="input" id={name} name={name} required value={form[name]} onChange={(event) => setForm({ ...form, [name]: event.target.value })} {...props} />{hint && <span className="hint">{hint}</span>}</div>
          ))}
          {message && <Alert>{message}</Alert>}
          <button type="submit" className="button button-primary" disabled={busy}>{busy && <Spinner />}{submitLabel}</button>
        </form>
        <p className="auth-switch">{children}</p>
      </div>
    </main>
  );
}

export default AuthForm;
