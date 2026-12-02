import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Icon from "../components/Icon";
import API from "../services/api";

function Register() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({ name: "", email: "", password: "" });
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (event) => setFormData((current) => ({ ...current, [event.target.name]: event.target.value }));
  const handleRegister = async (event) => {
    event.preventDefault();
    setMessage("");
    setSubmitting(true);
    try {
      const response = await API.post("/auth/register", formData);
      if (response.data.token) {
        localStorage.setItem("token", response.data.token);
        localStorage.setItem("user", JSON.stringify(response.data.user));
        navigate("/dashboard", { replace: true });
      } else {
        setMessage(response.data.message || "Account created. Please sign in.");
      }
    } catch (error) {
      console.error("Registration failed:", error);
      setMessage(error.response?.data?.message || "Registration failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <aside className="auth-showcase">
        <Link className="auth-brand" to="/login"><span className="brand-mark"><Icon name="activity" size={19} /></span>pulse<span className="brand-accent">api</span></Link>
        <div className="auth-showcase-content">
          <span className="auth-kicker">Built for teams that ship</span>
          <h1>Make reliability part of the rhythm.</h1>
          <p>Bring your endpoints into one workspace and get a clearer picture of service health as it changes.</p>
        </div>
        <div className="auth-proof"><Icon name="check" size={15} /> Your monitoring workspace starts here.</div>
      </aside>
      <main className="auth-form-side">
        <section className="auth-card">
          <h2>Create your account</h2>
          <p>Set up your PulseAPI workspace in a few steps.</p>
          <form onSubmit={handleRegister}>
            <div className="auth-field"><label htmlFor="register-name">Your name</label><input id="register-name" type="text" name="name" autoComplete="name" placeholder="Alex Morgan" value={formData.name} onChange={handleChange} required maxLength={100} /></div>
            <div className="auth-field"><label htmlFor="register-email">Email address</label><input id="register-email" type="email" name="email" autoComplete="email" placeholder="you@company.com" value={formData.email} onChange={handleChange} required /></div>
            <div className="auth-field"><label htmlFor="register-password">Password</label><input id="register-password" type="password" name="password" autoComplete="new-password" placeholder="Create a password" value={formData.password} onChange={handleChange} required /></div>
            {message && <p className="auth-message" role="alert">{message}</p>}
            <button className="button button-primary" type="submit" disabled={submitting}>{submitting ? "Creating account…" : "Create account"}</button>
          </form>
          <p className="auth-footer">Already have an account? <Link to="/login">Sign in</Link></p>
          <p className="auth-footnote">Your account is protected with secure authentication.</p>
        </section>
      </main>
    </div>
  );
}

export default Register;
