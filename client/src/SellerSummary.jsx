import { useCallback, useEffect, useState } from "react";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "http://localhost:5000" : "https://karma-store-api-9z8m.onrender.com")
).replace(/\/+$/, "");

const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export default function SellerSummary({ token }) {
  const [summary, setSummary] = useState({ grossSales: 0, deliveredSales: 0, unitsSold: 0, activeOrders: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchSummary = useCallback(async () => {
    const response = await fetch(`${API_BASE_URL}/api/v1/sellers/me/summary`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success === false) throw new Error(result.message || "Sales summary could not be loaded.");
    return result.summary || { grossSales: 0, deliveredSales: 0, unitsSold: 0, activeOrders: 0 };
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    fetchSummary()
      .then((nextSummary) => { if (!cancelled) setSummary(nextSummary); })
      .catch((err) => { if (!cancelled) setError(err.message || "Sales summary could not be loaded."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [fetchSummary]);

  async function loadSummary() {
    setLoading(true);
    setError("");
    try {
      setSummary(await fetchSummary());
    } catch (err) {
      setError(err.message || "Sales summary could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="seller-panel seller-summary-panel" id="earnings">
      <div className="seller-panel-heading">
        <div>
          <p className="seller-portal-kicker">SALES OVERVIEW</p>
          <h2>Sales & earnings snapshot</h2>
          <p>Gross product sales only. This is not a payable balance or settlement statement.</p>
        </div>
        <button type="button" className="seller-outline-button" onClick={loadSummary} disabled={loading}>
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>
      {error && <p className="seller-portal-alert error" role="alert">{error}</p>}
      <div className="seller-summary-grid">
        <article><span>Gross item sales</span><strong>{loading ? "—" : money(summary.grossSales)}</strong></article>
        <article><span>Delivered item sales</span><strong>{loading ? "—" : money(summary.deliveredSales)}</strong></article>
        <article><span>Units sold</span><strong>{loading ? "—" : Number(summary.unitsSold || 0).toLocaleString("en-IN")}</strong></article>
        <article><span>Orders in progress</span><strong>{loading ? "—" : Number(summary.activeOrders || 0).toLocaleString("en-IN")}</strong></article>
        <article><span>Approved commission rate</span><strong>{loading ? "—" : summary.commissionRatePercent == null ? "Not set" : `${summary.commissionRatePercent}%`}</strong></article>
        <article><span>Estimated commission</span><strong>{loading ? "—" : summary.estimatedCommission == null ? "—" : money(summary.estimatedCommission)}</strong></article>
        <article><span>Delivered sales after commission</span><strong>{loading ? "—" : summary.estimatedAfterCommission == null ? "—" : money(summary.estimatedAfterCommission)}</strong></article>
        <article><span>Delivered sales without saved rate</span><strong>{loading ? "—" : money(summary.unconfiguredCommissionSales)}</strong></article>
      </div>
      <p className="seller-summary-note">Commission uses the immutable rate snapshot saved when each order was placed. New policy changes do not rewrite past orders. This is not a wallet balance or payout. Payment gateway fees, taxes, returns, refunds and COD/payment reconciliation are not included.</p>
    </section>
  );
}
