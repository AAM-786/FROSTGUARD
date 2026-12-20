import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/ToastContext";

export function LoginPage() {
  const { login, confirmEmail, resendCode, authMode } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user = await login(email, password);
      pushToast(`Welcome back, ${user.displayName}.`, "success");
      navigate("/dashboard");
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      if (authMode === "cognito" && code === "UserNotConfirmedException") {
        setNeedsConfirmation(true);
        setError("Please confirm your email using the verification code sent to your inbox.");
      } else {
        setError(err instanceof Error ? err.message : "Sign-in failed.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await confirmEmail(email, verificationCode);
      const user = await login(email, password);
      pushToast(`Email verified. Welcome, ${user.displayName}.`, "success");
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid verification code.");
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    try {
      await resendCode(email);
      pushToast("Verification code resent to your email.", "info");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend code.");
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#101B35]">
            {needsConfirmation ? "Verify email" : "Sign in"}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {needsConfirmation
              ? `Enter the 6-digit confirmation code sent to ${email}.`
              : "Access your saved cricket grounds and alert rules."}
          </p>
        </div>

        {needsConfirmation ? (
          <form onSubmit={handleConfirm} className="space-y-4">
            <div>
              <label
                htmlFor="login-code"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Verification code
              </label>
              <input
                id="login-code"
                type="text"
                inputMode="numeric"
                required
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 text-sm font-semibold rounded-lg bg-[#101B35] text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {busy ? "Verifying..." : "Verify & sign in"}
            </button>

            <button
              type="button"
              onClick={handleResend}
              className="w-full text-xs text-sky-700 font-medium hover:text-sky-900 underline underline-offset-4"
            >
              Resend verification code
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm"
              />
            </div>

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 text-sm font-semibold rounded-lg bg-[#101B35] text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {busy ? "Signing in..." : "Sign in"}
            </button>
          </form>
        )}

        <p className="text-xs text-slate-500 text-center">
          New to FROSTGUARD AI?{" "}
          <Link
            to="/register"
            className="text-sky-700 font-medium underline underline-offset-4"
          >
            Create an account
          </Link>
        </p>

        <p className="text-[11px] text-slate-400 border-t border-slate-100 pt-3">
          {authMode === "cognito"
            ? "Secured with Amazon Cognito SRP authentication and in-memory JWT sessions (never stored in localStorage)."
            : "Local preview uses server-side scrypt password hashing with in-memory JWT sessions. Production AWS builds automatically use Amazon Cognito SRP when VITE_USER_POOL_ID and VITE_USER_POOL_CLIENT_ID are configured."}
        </p>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { register, confirmEmail, resendCode, authMode } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [awaitingCode, setAwaitingCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await register(email, password, displayName);
      if (res.requiresConfirmation) {
        setAwaitingCode(true);
        pushToast("Check your email for the Cognito verification code.", "info");
        return;
      }
      pushToast(`Account created for ${res.user?.displayName ?? email}.`, "success");
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await confirmEmail(email, verificationCode);
      pushToast("Email verified. You can now sign in.", "success");
      navigate("/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid verification code.");
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    try {
      await resendCode(email);
      pushToast("Verification code resent.", "info");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend code.");
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#101B35]">
            {awaitingCode ? "Confirm your email" : "Create account"}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {awaitingCode
              ? `Enter the 6-digit code sent to ${email} to activate your Cognito account.`
              : "Save favourite grounds, compare practice spots, and configure FrostAlert rules."}
          </p>
        </div>

        {awaitingCode ? (
          <form onSubmit={handleConfirm} className="space-y-4">
            <div>
              <label
                htmlFor="reg-code"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Verification code
              </label>
              <input
                id="reg-code"
                type="text"
                inputMode="numeric"
                required
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 text-sm font-semibold rounded-lg bg-[#101B35] text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {busy ? "Verifying..." : "Confirm email"}
            </button>

            <button
              type="button"
              onClick={handleResend}
              className="w-full text-xs text-sky-700 font-medium hover:text-sky-900 underline underline-offset-4"
            >
              Resend code
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="reg-name"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Name
              </label>
              <input
                id="reg-name"
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="reg-email"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Email
              </label>
              <input
                id="reg-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="reg-password"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                {authMode === "cognito"
                  ? "Password (8+ chars, uppercase, lowercase, number)"
                  : "Password (minimum 8 characters)"}
              </label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm"
              />
            </div>

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 text-sm font-semibold rounded-lg bg-[#101B35] text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {busy ? "Creating account..." : "Register"}
            </button>
          </form>
        )}

        <p className="text-xs text-slate-500 text-center">
          Already have an account?{" "}
          <Link
            to="/login"
            className="text-sky-700 font-medium underline underline-offset-4"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
