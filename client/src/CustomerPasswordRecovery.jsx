import { useEffect, useState } from "react";
import "./CustomerAccount.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "http://localhost:5000" : "https://karma-store-api-9z8m.onrender.com")
).replace(/\\/+$/, "");
const CUSTOMER_API = `${API_BASE_URL}/api/v1/customers`;

export default function CustomerPasswordRecovery() {
  const isReset = window.location.pathname.replace(/\\/+$/, "") === "/reset-password";
  const [token] = useState(() => new URLSearchParams(window.location.search).get("token") || "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (isReset && window.location.search) {
      window.history.replaceState({}, "", "/reset-password");
    }
  }, [isReset]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (isReset && password !== confirmation) {
        throw new Error("The passwords do not match.");
      }
      const response = await fetch(`${CUSTOMER_API}/${isReset ? "reset-password" : "forgot-password"}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(isReset ? { token, password } : { email: email.trim() }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Your request could not be completed.");
      }
      setNotice(isReset
        ? "Your password has been updated. You can now sign in."
        : result.message || "If an account exists for that email, reset instructions will be sent.");
      setEmail("");
      setPassword("");
      setConfirmation("");
    } catch (submitError) {
      setError(submitError.message || "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="customer-account-page">
      <header className="customer-account-header">
        <a className="customer-account-brand" href="/">KARVIO<span>.</span></a>
        <a className="customer-back-link" href="/account">Back to sign in</a>
      </header>
      <section className="customer-account-shell">
        <section className="customer-auth-card">
          <div className="customer-auth-intro">
            <p className="customer-eyebrow">ACCOUNT SECURITY</p>
            <h1>{isReset ? "Choose a new password" : "Reset your password"}</h1>
            <p>{isReset
              ? "Create a new password to secure your KARVIO account."
              : "Enter your account email. If it is registered, we will send reset instructions."}</p>
          </div>
          {isReset && !token ? (
            <p className="customer-form-error" role="alert">This reset link is missing or invalid. Request a new link.</p>
          ) : (
            <form className="customer-auth-form" onSubmit={submit}>
              {!isReset ? (
                <>
                  <label htmlFor="recovery-email">Email address</label>
                  <input id="recovery-email" type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} required />
                </>
              ) : (
                <>
                  <label htmlFor="recovery-password">New password</label>
                  <input id="recovery-password" type="password" autoComplete="new-password" minLength={12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} required />
                  <small className="customer-password-hint">Use 12–128 characters.</small>
                  <label htmlFor="recovery-confirmation">Confirm new password</label>
                  <input id="recovery-confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={128} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required />
                </>
              )}
              {error && <p className="customer-form-error" role="alert">{error}</p>}
              {notice && <p className="customer-form-notice" role="status">{notice}</p>}
              <button className="customer-primary-button" type="submit" disabled={busy}>{busy ? "Please wait…" : isReset ? "Update password" : "Send reset instructions"}</button>
            </form>
          )}
          {notice && isReset && <p className="customer-auth-footnote"><a className="customer-back-link" href="/account">Return to sign in</a></p>}
        </section>
      </section>
    </main>
  );
}
