import { PasswordField } from "../components/PasswordField";
import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthCard from "@/features/auth/components/AuthCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/AuthContext";
import { ROUTES } from "@/pages/routes/routes";

export default function Signup() {
  const navigate = useNavigate();
  // signup() comes from AuthContext.
  const { signup, user } = useAuth();

  const [form, setForm] = useState({ name: "", email: "", password: "", confirmPassword: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) navigate(ROUTES.dashboard, { replace: true });
  }, [user, navigate]);

  const handleChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  };

  const validate = () => {
    if (!form.name.trim()) return "Enter your full name.";
    if (!/^\S+@\S+\.\S+$/.test(form.email)) return "Enter a valid email address.";
    if (form.password.length < 8) return "Password must be at least 8 characters.";
    if (form.password !== form.confirmPassword) return "Passwords don't match.";
    return "";
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError("");
    setLoading(true);
    try {
      await signup({ username: form.name.trim(), email: form.email, password: form.password });
      navigate(ROUTES.dashboard, { replace: true });
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || "Couldn't create your account.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCard
      title="Open an account"
      subtitle="Create your free paper trading account."
      footer={
        <>
          Already have an account?{" "}
          <Link to={ROUTES.login} className="story-link font-semibold text-accent">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">Full name</Label>
          <Input
            id="name"
            name="name"
            type="text"
            autoComplete="name"
            placeholder="Jane Doe"
            value={form.name}
            required
            onChange={handleChange}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={form.email}
            required
            onChange={handleChange}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="password">Password</Label>
          <PasswordField
            id="password"
            minLength={8}
            name="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={form.password}
            required
            onChange={handleChange}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="confirmPassword">Confirm password</Label>
          <PasswordField
            aria-invalid={Boolean(form.confirmPassword && form.confirmPassword !== form.password)}
            id="confirmPassword"
            name="confirmPassword"
            autoComplete="new-password"
            placeholder="Re-enter your password"
            value={form.confirmPassword}
            required
            onChange={handleChange}
          />
        </div>

        {form.confirmPassword && form.confirmPassword !== form.password && (
          <p className="text-sm text-negative">Passwords don’t match.</p>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
        )}

        <Button type="submit" disabled={loading} className="mt-1 h-12 w-full">
          {loading ? "Creating account…" : "Open account"}
        </Button>

        <p className="text-center text-[11px] text-muted-foreground">
          Only virtual funds are used. No bank details required.
        </p>
      </form>
    </AuthCard>
  );
}




