import { Link } from "react-router-dom";
import AuthForm from "../components/AuthForm";

const FIELDS = [
  { name: "name", label: "Name", type: "text", autoComplete: "name", maxLength: 100 },
  { name: "email", label: "Email", type: "email", autoComplete: "email" },
  { name: "password", label: "Password", type: "password", autoComplete: "new-password", minLength: 8, maxLength: 72, hint: "At least 8 characters" },
];

function Register() {
  return (
    <AuthForm title="Create an account" description="Monitor your APIs and find out when they fail." path="/auth/register" fields={FIELDS} submitLabel="Create account">
      Already have an account? <Link className="link" to="/login">Sign in</Link>
    </AuthForm>
  );
}

export default Register;
