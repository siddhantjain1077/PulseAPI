import { Link, useSearchParams } from "react-router-dom";
import AuthForm from "../components/AuthForm";

const FIELDS = [
  { name: "email", label: "Email", type: "email", autoComplete: "email" },
  { name: "password", label: "Password", type: "password", autoComplete: "current-password" },
];

function Login() {
  const [params] = useSearchParams();
  return (
    <AuthForm title="Sign in" description="See how your APIs are doing." notice={params.has("expired") ? "Your session ended. Sign in again." : ""} path="/auth/login" fields={FIELDS} submitLabel="Sign in">
      New to PulseAPI? <Link className="link" to="/register">Create an account</Link>
    </AuthForm>
  );
}

export default Login;
