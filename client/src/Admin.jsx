import { useState } from "react";
import "./Admin.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV
    ? "http://localhost:5000"
    : "https://karma-store-api-9z8m.onrender.com")
).replace(/\/+$/, "");

const API_ROOT = `${API_BASE_URL}/api/v1`;
const ORDERS_URL = `${API_ROOT}/orders`;
const LOGIN_URL = `${API_ROOT}/admin/login`;
const AI_TESTING_URL = `${API_ROOT}/ai-testing`;

const statuses = [
  "Pending",
  "Confirmed",
  "Shipped",
  "Delivered",
  "Cancelled",
];

function money(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN")}`;
}

function Admin() {
  const [password, setPassword] = useState("");
  const [adminToken, setAdminToken] = useState("");
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [updatingId, setUpdatingId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [selectedTestModule, setSelectedTestModule] = useState("product");
  const [testPlan, setTestPlan] = useState(null);
  const [testPlanLoading, setTestPlanLoading] = useState(false);
  const [testPlanError, setTestPlanError] = useState("");
  const [ollamaStatus, setOllamaStatus] = useState(null);
  const [ollamaStatusLoading, setOllamaStatusLoading] = useState(false);
  const [ollamaRequirement, setOllamaRequirement] = useState("");
  const [ollamaPlan, setOllamaPlan] = useState(null);
  const [ollamaLoading, setOllamaLoading] = useState(false);
  const [ollamaError, setOllamaError] = useState("");

  async function apiRequest(url, options = {}, token = adminToken) {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });

    const result = await response.json().catch(() => ({
      success: false,
      message: "Backend ne valid JSON response nahi diya.",
    }));

    if (!response.ok || result.success === false) {
      if (response.status === 401) {
        setAdminToken("");
        setOrders([]);
      }
      throw new Error(result.message || `Request failed (HTTP ${response.status}).`);
    }

    return result;
  }

  async function generateTestPlan() {
    setTestPlanLoading(true);
    setTestPlanError("");
    setTestPlan(null);
    try {
      const result = await apiRequest(`${AI_TESTING_URL}/plans`, {
        method: "POST",
        body: JSON.stringify({ module: selectedTestModule, limit: 50 }),
      });
      setTestPlan(result.plan || null);
    } catch (err) {
      setTestPlanError(err.message || "Test plan generate nahi hua.");
    } finally {
      setTestPlanLoading(false);
    }
  }

  async function checkOllamaStatus() {
    setOllamaStatusLoading(true);
    setOllamaError("");
    try {
      const result = await apiRequest(`${AI_TESTING_URL}/ollama/status`);
      setOllamaStatus(result);
    } catch (err) {
      setOllamaStatus({ available: false, reason: err.message });
      setOllamaError(err.message || "Ollama status check failed.");
    } finally {
      setOllamaStatusLoading(false);
    }
  }

  async function generateOllamaSuggestions() {
    const requirement = ollamaRequirement.trim();
    if (!requirement) {
      setOllamaError("Enter a requirement before generating AI test cases.");
      return;
    }
    setOllamaLoading(true);
    setOllamaError("");
    setOllamaPlan(null);
    try {
      const result = await apiRequest(`${AI_TESTING_URL}/ollama/test-suggestions`, {
        method: "POST",
        body: JSON.stringify({ module: selectedTestModule, requirement }),
      });
      setOllamaPlan(result.plan || null);
    } catch (err) {
      setOllamaError(err.message || "Ollama could not generate suggestions.");
    } finally {
      setOllamaLoading(false);
    }
  }

  async function loadOrders(token = adminToken) {
    setLoading(true);
    setError("");
    setMessage("");

    try {
      const result = await apiRequest(ORDERS_URL, {}, token);
      setOrders(Array.isArray(result.orders) ? result.orders : []);
      setMessage(`${result.count ?? result.orders?.length ?? 0} orders mil gaye.`);
    } catch (err) {
      setError(err.message || "Orders load nahi hue.");
    } finally {
      setLoading(false);
    }
  }

  async function signIn(event) {
    event.preventDefault();
    if (!password) {
      setError("Admin password enter karein.");
      return;
    }

    setLoading(true);
    setError("");
    setMessage("");

    try {
      const result = await apiRequest(LOGIN_URL, {
        method: "POST",
        body: JSON.stringify({ password }),
      }, "");

      if (!result.accessToken) {
        throw new Error("Backend ne admin session token nahi diya. Render deployment aur JWT configuration check karein.");
      }

      const token = result.accessToken;
      setAdminToken(token);
      setPassword("");
      await loadOrders(token);
    } catch (err) {
      setError(err.message || "Admin login failed.");
    } finally {
      setLoading(false);
    }
  }

  async function updateStatus(orderId, status) {
    setUpdatingId(orderId);
    setError("");
    setMessage("");

    try {
      const result = await apiRequest(`${ORDERS_URL}/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });

      setOrders((currentOrders) =>
        currentOrders.map((order) =>
          order._id === orderId
            ? { ...order, status: result.order?.status || status }
            : order
        )
      );

      setMessage(`Order status ${status} ho gaya.`);
    } catch (err) {
      setError(err.message || "Status update nahi hua.");
    } finally {
      setUpdatingId("");
    }
  }

  function logout() {
    setPassword("");
    setAdminToken("");
    setOrders([]);
    setError("");
    setMessage("");
  }

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="admin-eyebrow">KARVIO STORE</p>
          <h1>Admin Panel</h1>
          <p>Orders aur delivery status manage karein.</p>
        </div>

        <div className="admin-toolbar-actions">
          <a className="admin-store-link" href="/admin/products">Manage Products →</a>
          <a className="admin-store-link" href="/">← Back to Store</a>
        </div>
      </header>

      {!adminToken && (
        <form className="admin-login" onSubmit={signIn}>
          <h2>Admin Login</h2>
          <p>Apna ADMIN_PASSWORD enter karein. Login ke baad secure, short-lived session token use hoga.</p>

          <label htmlFor="admin-password">Admin Password</label>
          <input
            id="admin-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />

          {error && <p className="admin-error" role="alert">{error}</p>}

          <button type="submit" disabled={loading}>
            {loading ? "Checking..." : "Login and View Orders"}
          </button>
        </form>
      )}

      {adminToken && (
        <>
          <section className="admin-toolbar">
            <div>
              <h2>Customer Orders</h2>
              <p>Total shown: {orders.length}</p>
            </div>

            <div className="admin-toolbar-actions">
              <button
                type="button"
                onClick={() => loadOrders()}
                disabled={loading}
              >
                {loading ? "Refreshing..." : "Refresh Orders"}
              </button>

              <button type="button" className="admin-logout" onClick={logout}>
                Logout
              </button>
            </div>
          </section>

          <section className="admin-ai-testing">
            <div className="admin-ai-testing-heading">
              <div>
                <p className="admin-eyebrow">KARVIO QUALITY CENTER</p>
                <h2>AI-assisted Testing</h2>
                <p>Marketplace module select karke reviewable test scenarios generate karein.</p>
              </div>
              <div className="admin-ai-testing-controls">
                <label htmlFor="ai-test-module">Testing module</label>
                <select
                  id="ai-test-module"
                  value={selectedTestModule}
                  onChange={(event) => setSelectedTestModule(event.target.value)}
                >
                  <option value="product">Product</option>
                  <option value="seller">Seller</option>
                  <option value="cart">Cart</option>
                  <option value="order">Orders & Checkout</option>
                  <option value="security">Security & API</option>
                </select>
                <button type="button" onClick={generateTestPlan} disabled={testPlanLoading}>
                  {testPlanLoading ? "Generating..." : "Generate Test Plan"}
                </button>
              </div>
            </div>
            <p className="admin-ai-testing-note">Planning only: this action does not execute live tests or change customer/order data.</p>
            <div className="admin-ollama-panel">
              <div className="admin-ollama-heading">
                <div>
                  <h3>Local AI Engine · Ollama</h3>
                  <p>Generate requirement-based QA scenarios with your locally hosted model.</p>
                </div>
                <button type="button" className="admin-ollama-secondary" onClick={checkOllamaStatus} disabled={ollamaStatusLoading}>
                  {ollamaStatusLoading ? "Checking..." : "Check Ollama"}
                </button>
              </div>
              {ollamaStatus && (
                <div className={`admin-ollama-status ${ollamaStatus.available ? "is-online" : "is-offline"}`} role="status">
                  <strong>{ollamaStatus.available ? "Ollama reachable" : "Ollama unavailable"}</strong>
                  <span>Model: {ollamaStatus.model || "Not configured"}</span>
                  {ollamaStatus.modelInstalled !== undefined && <span>{ollamaStatus.modelInstalled ? "Configured model installed" : "Configured model not installed"}</span>}
                  {ollamaStatus.reason && <span>{ollamaStatus.reason}</span>}
                </div>
              )}
              <label htmlFor="ollama-requirement">QA requirement</label>
              <textarea id="ollama-requirement" value={ollamaRequirement} onChange={(event) => setOllamaRequirement(event.target.value.slice(0, 3000))} maxLength={3000} rows={3} placeholder="Example: Verify checkout prevents ordering more units than available stock." />
              <div className="admin-ollama-actions">
                <span>{ollamaRequirement.length}/3000 characters · Do not include customer or payment data.</span>
                <button type="button" onClick={generateOllamaSuggestions} disabled={ollamaLoading || !ollamaRequirement.trim()}>
                  {ollamaLoading ? "Generating..." : "Generate AI Test Cases"}
                </button>
              </div>
              {ollamaError && <p className="admin-error" role="alert">{ollamaError}</p>}
              {ollamaPlan && (
                <div className="admin-test-plan" aria-live="polite">
                  <div className="admin-test-plan-summary">
                    <strong>{ollamaPlan.total} AI-generated scenarios</strong>
                    <span>Model: {ollamaPlan.model}</span>
                    <span>Status: Not run</span>
                  </div>
                  <div className="admin-test-case-list">
                    {ollamaPlan.testCases.map((testCase) => (
                      <article className="admin-test-case" key={testCase.id}>
                        <div className="admin-test-case-title">
                          <strong>{testCase.id} · {testCase.title}</strong>
                          <span className={`admin-test-priority priority-${testCase.priority}`}>{testCase.priority}</span>
                        </div>
                        {testCase.preconditions && <p><strong>Preconditions:</strong> {testCase.preconditions}</p>}
                        {testCase.steps?.length > 0 && <div className="admin-ai-steps"><strong>Steps</strong><ol>{testCase.steps.map((step, index) => <li key={index}>{step}</li>)}</ol></div>}
                        <p><strong>Expected result:</strong> {testCase.expectedResult}</p>
                        <span className="admin-test-not-run">AI suggestion · Not executed</span>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {testPlanError && <p className="admin-error" role="alert">{testPlanError}</p>}
            {testPlan && (
              <div className="admin-test-plan" aria-live="polite">
                <div className="admin-test-plan-summary">
                  <strong>{testPlan.total} test scenarios</strong>
                  <span>Module: {testPlan.module}</span>
                  <span>Status: Not run</span>
                </div>
                <div className="admin-test-case-list">
                  {testPlan.testCases.map((testCase) => (
                    <article className="admin-test-case" key={testCase.id}>
                      <div className="admin-test-case-title">
                        <strong>{testCase.id} · {testCase.title}</strong>
                        <span className={`admin-test-priority priority-${testCase.priority}`}>{testCase.priority}</span>
                      </div>
                      <p><strong>Test data:</strong> {testCase.testData}</p>
                      <p><strong>Expected:</strong> {testCase.expectedResult}</p>
                      <span className="admin-test-not-run">Not run</span>
                    </article>
                  ))}
                </div>
              </div>
            )}
          </section>

          {error && <p className="admin-error" role="alert">{error}</p>}
          {message && <p className="admin-message" role="status">{message}</p>}

          {orders.length === 0 ? (
            <section className="admin-empty">
              <h3>Abhi koi order nahi hai</h3>
              <p>Customer ka order aane par yahan dikhai dega.</p>
            </section>
          ) : (
            <section className="admin-orders">
              {orders.map((order) => (
                <article className="admin-order-card" key={order._id}>
                  <div className="admin-order-heading">
                    <div>
                      <span className="admin-muted">Order ID</span>
                      <strong>{order._id}</strong>
                      <span className="admin-muted">
                        {order.createdAt
                          ? new Date(order.createdAt).toLocaleString("en-IN")
                          : ""}
                      </span>
                    </div>

                    <span className="admin-status">{order.status}</span>
                  </div>

                  <div className="admin-order-grid">
                    <div>
                      <h3>Customer Details</h3>
                      <p><strong>Name:</strong> {order.customer?.name}</p>
                      <p><strong>Mobile:</strong> {order.customer?.phone}</p>
                      <p>
                        <strong>Address:</strong>{" "}
                        {[
                          order.customer?.address,
                          order.customer?.city,
                          order.customer?.state,
                          order.customer?.pincode,
                        ].filter(Boolean).join(", ")}
                      </p>
                    </div>

                    <div>
                      <h3>Order Summary</h3>

                      {(order.items || []).map((item, index) => (
                        <p key={`${order._id}-${index}`}>
                          {item.name} — Size {item.size} × {item.quantity}
                          {" · "}{money(item.price * item.quantity)}
                        </p>
                      ))}

                      <p>Subtotal: <strong>{money(order.subtotal)}</strong></p>
                      <p>Shipping: <strong>{money(order.shippingFee)}</strong></p>
                      <p className="admin-total">
                        Total: <strong>{money(order.total)}</strong>
                      </p>
                      <p>Payment: {order.paymentMethod || "COD"}</p>
                    </div>
                  </div>

                  <div className="admin-status-controls">
                    <label htmlFor={`status-${order._id}`}>
                      Update Order Status
                    </label>

                    <select
                      id={`status-${order._id}`}
                      value={order.status}
                      disabled={updatingId === order._id}
                      onChange={(event) =>
                        updateStatus(order._id, event.target.value)
                      }
                    >
                      {statuses.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>

                    {updatingId === order._id && (
                      <span>Saving...</span>
                    )}
                  </div>
                </article>
              ))}
            </section>
          )}
        </>
      )}

      <footer className="admin-footer">
        KARVIO Admin · Keep customer information private
      </footer>
    </main>
  );
}

export default Admin;
