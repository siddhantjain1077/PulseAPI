import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Icon from "../components/Icon";
import API from "../services/api";

function Login() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({ email: "", password: "" });
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (event) => setFormData((current) => ({ ...current, [event.target.name]: event.target.value }));
  const handleLogin = async (event) => {
    event.preventDefault();
    setMessage("");
    setSubmitting(true);
    try {
      const response = await API.post("/auth/login", formData);
      localStorage.setItem("token", response.data.token);
      localStorage.setItem("user", JSON.stringify(response.data.user));
      navigate("/dashboard", { replace: true });
    } catch (error) {
      console.error("Login failed:", error);
      setMessage(error.response?.data?.message || "Login failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <aside className="auth-showcase">
        <Link className="auth-brand" to="/login"><span className="brand-mark"><Icon name="activity" size={19} /></span>pulse<span className="brand-accent">api</span></Link>
        <div className="auth-showcase-content">
          <span className="auth-kicker">API reliability, in focus</span>
          <h1>Know when your APIs need you.</h1>
          <p>Keep an eye on availability, response times, and service incidents from one clear, dependable workspace.</p>
        </div>
        <div className="auth-proof"><Icon name="check" size={15} /> Monitoring signals, without the noise.</div>
      </aside>
      <main className="auth-form-side">
        <section className="auth-card">
          <h2>Welcome back</h2>
          <p>Sign in to your PulseAPI workspace.</p>
          <form onSubmit={handleLogin}>
            <div className="auth-field"><label htmlFor="login-email">Email address</label><input id="login-email" type="email" name="email" autoComplete="email" placeholder="you@company.com" value={formData.email} onChange={handleChange} required /></div>
            <div className="auth-field"><label htmlFor="login-password">Password</label><input id="login-password" type="password" name="password" autoComplete="current-password" placeholder="Enter your password" value={formData.password} onChange={handleChange} required /></div>
            {message && <p className="auth-message" role="alert">{message}</p>}
            <button className="button button-primary" type="submit" disabled={submitting}>{submitting ? "Signing in…" : "Sign in"}</button>
          </form>
          <p className="auth-footer">New to PulseAPI? <Link to="/register">Create an account</Link></p>
          <p className="auth-footnote">Secure access to your API monitoring workspace.</p>
        </section>
      </main>
    </div>
  );
}

export default Login;
