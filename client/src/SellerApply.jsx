import { useState } from "react";
import "./SellerApply.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV
    ? "http://localhost:5000"
    : "https://karma-store-api-9z8m.onrender.com")
).replace(/\/+$/, "");

const INITIAL_FORM = {
  businessName: "",
  ownerName: "",
  email: "",
  phone: "",
  gstin: "",
  businessAddress: "",
};

export default function SellerApply() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function submitApplication(event) {
    event.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/sellers/applications`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          businessName: form.businessName.trim(),
          ownerName: form.ownerName.trim(),
          email: form.email.trim().toLowerCase(),
          phone: form.phone.replace(/\D/g, ""),
          gstin: form.gstin.trim().toUpperCase(),
          businessAddress: form.businessAddress.trim(),
        }),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Application submit nahi ho saki. Please try again.");
      }

      setFeedback({
        type: "success",
        message: result.message || "Application submitted successfully.",
        reference: result.applicationId,
      });
      setForm(INITIAL_FORM);
    } catch (error) {
      setFeedback({
        type: "error",
        message: error.message || "Server se connection nahi ho raha.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="seller-apply-page">
      <section className="seller-apply-intro">
        <p className="seller-kicker">KARVIO PARTNER PROGRAM</p>
        <h1>Grow your business with KARVIO.</h1>
        <p>Apne products ko naye customers tak pahunchaiye. Seller application submit karein; KARVIO team review ke baad aapse contact karegi.</p>
        <div className="seller-benefits">
          <span>✓ Multi-category marketplace</span>
          <span>✓ Application status review</span>
          <span>✓ Seller support from our team</span>
        </div>
      </section>

      <section className="seller-apply-card">
        <div className="seller-form-heading">
          <p className="seller-kicker">GET STARTED</p>
          <h2>Seller registration</h2>
          <p>Sabhi required details sahi bharein. GSTIN optional hai.</p>
        </div>

        {feedback && (
          <div className={`seller-feedback ${feedback.type}`} role={feedback.type === "error" ? "alert" : "status"}>
            <strong>{feedback.type === "success" ? "Application received" : "Unable to submit"}</strong>
            <p>{feedback.message}</p>
            {feedback.reference && <small>Reference ID: {feedback.reference}</small>}
          </div>
        )}

        <form className="seller-apply-form" onSubmit={submitApplication}>
          <label htmlFor="seller-business">Business name *</label>
          <input id="seller-business" name="businessName" value={form.businessName} onChange={updateField} maxLength={120} autoComplete="organization" required placeholder="Your store or business name" />

          <label htmlFor="seller-owner">Owner full name *</label>
          <input id="seller-owner" name="ownerName" value={form.ownerName} onChange={updateField} maxLength={100} autoComplete="name" required placeholder="Your full name" />

          <label htmlFor="seller-email">Business email *</label>
          <input id="seller-email" name="email" type="email" value={form.email} onChange={updateField} maxLength={254} autoComplete="email" required placeholder="you@example.com" />

          <label htmlFor="seller-phone">Mobile number *</label>
          <input id="seller-phone" name="phone" type="tel" inputMode="numeric" value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value.replace(/\D/g, "").slice(0, 10) }))} pattern="[6-9][0-9]{9}" maxLength={10} autoComplete="tel" required placeholder="10-digit Indian mobile number" />

          <label htmlFor="seller-gstin">GSTIN <span>(optional)</span></label>
          <input id="seller-gstin" name="gstin" value={form.gstin} onChange={updateField} maxLength={15} autoCapitalize="characters" placeholder="15-character GSTIN" />

          <label htmlFor="seller-address">Business address *</label>
          <textarea id="seller-address" name="businessAddress" value={form.businessAddress} onChange={updateField} rows={4} maxLength={500} autoComplete="street-address" required placeholder="Full business address, city, state and PIN code" />

          <p className="seller-privacy-note">Aapki details sirf seller application review ke liye use hongi. Application submit karne se seller account automatically create nahi hota.</p>
          <button className="seller-submit-button" type="submit" disabled={submitting}>
            {submitting ? "Submitting..." : "Submit seller application"}
          </button>
        </form>
        <a className="seller-back-link" href="/">← Back to KARVIO shopping</a>
      </section>
    </main>
  );
}
