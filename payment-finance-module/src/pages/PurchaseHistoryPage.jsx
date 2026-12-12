import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/shared/Navbar";
import Footer from "../components/shared/Footer";
import Toast from "../components/shared/Toast";
import { ordersApi, deliveryApi, financeApi } from "../api/auth";

const peso = (n) =>
  "₱" + Number(n).toLocaleString("en-PH", { minimumFractionDigits: 2 });
const dateFmt = (v) =>
  v
    ? new Date(v.replace(" ", "T")).toLocaleString("en-PH", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";

const CANCELABLE = ["pending", "to_ship"];

const STATUS_STYLE = {
  pending: { bg: "var(--orange-l)", fg: "var(--orange-d)", label: "Pending" },
  to_ship: { bg: "#e8eefc", fg: "#4a60b8", label: "To ship" },
  shipped: { bg: "#e8eefc", fg: "#4a60b8", label: "Shipped" },
  out_for_delivery: { bg: "#fdf1e0", fg: "#c66f00", label: "Out for delivery" },
  delivered: { bg: "#e6f6ec", fg: "#2f8a68", label: "Delivered" },
  cancelled: { bg: "#fde8e8", fg: "#c23b3b", label: "Cancelled" },
};

function normalizeOrders(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Map();

  for (const raw of rawList) {
    if (!raw || typeof raw !== "object") continue;
    const key = String(raw.id ?? raw.order_no ?? "").trim();
    if (!key) continue;

    if (!seen.has(key)) {
      seen.set(key, {
        ...raw,
        items: Array.isArray(raw.items) ? [...raw.items] : [],
      });
    } else if (Array.isArray(raw.items) && raw.items.length > 0) {
      const existing = seen.get(key);
      const itemKeys = new Set(
        existing.items.map(
          (it, idx) =>
            `${it.id ?? it.order_item_id ?? ""}|${it.name ?? ""}|${it.size ?? ""}|${it.color ?? ""}|${it.quantity ?? idx}`,
        ),
      );
      for (let idx = 0; idx < raw.items.length; idx += 1) {
        const it = raw.items[idx];
        const ik = `${it.id ?? it.order_item_id ?? ""}|${it.name ?? ""}|${it.size ?? ""}|${it.color ?? ""}|${it.quantity ?? idx}`;
        if (!itemKeys.has(ik)) {
          itemKeys.add(ik);
          existing.items.push(it);
        }
      }
    }
  }

  return Array.from(seen.values());
}

function ItemThumb({ item }) {
  const [failed, setFailed] = useState(false);
  if (!item.image || failed)
    return (
      <span style={{ fontSize: 11, color: "var(--muted)" }}>{item.name}</span>
    );
  return (
    <img
      src={item.image}
      alt={item.name}
      style={{ width: "100%", height: "100%", objectFit: "cover" }}
      onError={() => setFailed(true)}
    />
  );
}

export default function PurchaseHistoryPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState({ message: "", type: "info" });
  const [cancelOpenId, setCancelOpenId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [payments, setPayments] = useState([]);
  const [paymentsLoading, setPaymentsLoading] = useState(true);
  const [expandedPaymentId, setExpandedPaymentId] = useState(null);
  const [paymentsError, setPaymentsError] = useState("");
  const [refundPaymentId, setRefundPaymentId] = useState(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundSubmitting, setRefundSubmitting] = useState(false);

  function loadOrders() {
    return ordersApi
      .list()
      .then((res) => setOrders(normalizeOrders(res.data || [])))
      .catch((err) => {
        if (err.status === 401) setAuthRequired(true);
        else setError(err.message);
      });
  }

  useEffect(() => {
    loadOrders().finally(() => setLoading(false));
    financeApi.history()
      .then((res) => setPayments(Array.isArray(res.data) ? res.data : []))
      .catch((err) => {
        if (err.status === 401) setAuthRequired(true);
        else setPaymentsError(err.message || "Could not load payment history.");
      })
      .finally(() => setPaymentsLoading(false));
  }, []);

  async function submitRefund(paymentId) {
    setRefundSubmitting(true);
    try {
      await financeApi.requestRefund(paymentId, refundAmount, refundReason);
      const res = await financeApi.history();
      setPayments(Array.isArray(res.data) ? res.data : []);
      setRefundPaymentId(null);
      setRefundAmount("");
      setRefundReason("");
      setToast({ message: "Refund request submitted for review.", type: "success" });
    } catch (err) {
      setToast({ message: err.message || "Could not submit your refund request.", type: "error" });
    } finally {
      setRefundSubmitting(false);
    }
  }

  async function handleCancel(order) {
    setCancellingId(order.id);
    try {
      await deliveryApi.cancel(order.order_no);
      await loadOrders();
      setCancelOpenId(null);
      setToast({
        message: "Order cancelled. Any amount paid will be refunded.",
        type: "success",
      });
    } catch (err) {
      if (err.status === 401) setAuthRequired(true);
      else setToast({ message: err.message, type: "error" });
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <>
      <Navbar />
      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: "", type: "info" })}
      />
      <main
        style={{
          maxWidth: 1100,
          margin: "40px auto",
          padding: "0 clamp(14px,3vw,40px) 60px",
        }}
      >
        <nav
          aria-label="Breadcrumb"
          style={{ fontSize: 13, color: "var(--muted)", marginBottom: 18 }}
        >
          <Link
            to="/"
            style={{ color: "var(--slate)", textDecoration: "none" }}
          >
            Home
          </Link>
          <span style={{ margin: "0 8px" }}>&gt;</span>
          <span style={{ color: "var(--slate-d)", fontWeight: 600 }}>
            Purchase History
          </span>
        </nav>

        <h1
          style={{
            fontFamily: "'Montserrat Alternates', sans-serif",
            fontSize: "clamp(26px,4vw,34px)",
            fontWeight: 900,
            color: "var(--slate)",
            marginBottom: 24,
          }}
        >
          Purchase History
        </h1>

        <section
          aria-labelledby="payment-history-title"
          style={{ marginBottom: 28, padding: 20, background: "#fff", border: "1px solid #f0eade", borderRadius: 16 }}
        >
          <h2 id="payment-history-title" style={{ color: "var(--slate)", fontSize: 18, fontWeight: 800, marginBottom: 12 }}>
            Payment history
          </h2>
          {paymentsLoading ? (
            <p style={{ color: "var(--muted)" }}>Loading payments…</p>
          ) : paymentsError ? (
            <p role="alert" style={{ color: "#E5484D" }}>{paymentsError}</p>
          ) : payments.length === 0 ? (
            <p style={{ color: "var(--muted)" }}>No payment transactions yet.</p>
          ) : (
            <div style={{ display: "grid", gap: 12 }}>
              {payments.map((payment) => {
                const refundable = (payment.refunds || [])
                  .filter((refund) => ["pending", "approved", "completed"].includes(refund.status))
                  .reduce((sum, refund) => sum + Number(refund.amount || 0), 0);
                const remaining = Math.max(0, Number(payment.amount) - refundable);
                const canRequest = payment.status === "paid"
                  && ["delivered", "cancelled"].includes(payment.order_status)
                  && remaining > 0;
                const expanded = expandedPaymentId === payment.payment_id;
                const isDemo = ["gcash", "maya"].includes(payment.method) && /^MTH-(GC|MY)-/.test(String(payment.reference_no || ""));
                return (
                  <article key={payment.payment_id} style={{ padding: 14, border: "1px solid #f0eade", borderRadius: 12 }}>
                    <button type="button" aria-expanded={expanded} aria-controls={`payment-details-${payment.payment_id}`} onClick={() => setExpandedPaymentId(expanded ? null : payment.payment_id)} style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", width: "100%", border: 0, padding: 0, background: "transparent", textAlign: "left", cursor: "pointer", font: "inherit" }}>
                      <div>
                        <strong style={{ color: "var(--slate)" }}>{payment.order_no}</strong>
                        <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 3 }}>
                          {String(payment.method || "").toUpperCase()} · {payment.reference_no || "No reference"} · {dateFmt(payment.created_at)}
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <strong style={{ color: "var(--slate)" }}>{peso(payment.amount)}</strong>
                        <div style={{ color: payment.status === "paid" ? "#2f8a68" : "var(--muted)", fontSize: 12, textTransform: "capitalize" }}>
                          {payment.status}
                        </div>
                      </div>
                    </button>
                    {expanded && (
                      <div id={`payment-details-${payment.payment_id}`} style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid #f0eade", fontSize: 13 }}>
                        <h3 style={{ color: "var(--slate)", fontWeight: 800, marginBottom: 10 }}>Payment details</h3>
                        <dl style={{ display: "grid", gridTemplateColumns: "minmax(110px, 1fr) minmax(0, 2fr)", gap: "8px 12px", overflowWrap: "anywhere" }}>
                          <dt>Order number</dt><dd>{payment.order_no}</dd>
                          <dt>Payment method</dt><dd>{String(payment.method || "—").toUpperCase()}</dd>
                          <dt>Amount</dt><dd>{peso(payment.amount)}</dd>
                          <dt>Payment status</dt><dd style={{ textTransform: "capitalize" }}>{payment.status || "Unknown"}</dd>
                          <dt>Order status</dt><dd style={{ textTransform: "capitalize" }}>{String(payment.order_status || "Unknown").replace(/_/g, " ")}</dd>
                          <dt>Reference ID</dt><dd>{payment.reference_no || "Not available"}</dd>
                          <dt>Order date</dt><dd>{dateFmt(payment.created_at)}</dd>
                          <dt>Paid date</dt><dd>{payment.paid_at ? dateFmt(payment.paid_at) : "Not available"}</dd>
                        </dl>
                        {import.meta.env.DEV && isDemo && ["pending", "failed"].includes(payment.status) && (
                          <Link to={`/wallet-demo/${payment.order_id}`} style={{ display: "inline-block", color: "#28764a", fontWeight: 700, marginTop: 10 }}>Continue payment</Link>
                        )}
                      </div>
                    )}
                    {payment.refunds?.map((refund) => (
                      <p key={refund.id} style={{ color: "var(--muted)", fontSize: 12, margin: "8px 0 0" }}>
                        Refund {peso(refund.amount)} · {refund.status}{refund.provider_reference ? ` · Ref ${refund.provider_reference}` : ""}
                      </p>
                    ))}
                    {canRequest && refundPaymentId !== payment.payment_id && (
                      <button
                        type="button"
                        onClick={() => {
                          setRefundPaymentId(payment.payment_id);
                          setRefundAmount(remaining.toFixed(2));
                        }}
                        style={{ marginTop: 10, padding: "7px 14px", border: "1px solid #f0eade", borderRadius: 999, color: "var(--slate)", background: "#fff", fontWeight: 700, cursor: "pointer" }}
                      >
                        Request refund
                      </button>
                    )}
                    {refundPaymentId === payment.payment_id && (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          submitRefund(payment.payment_id);
                        }}
                        style={{ display: "grid", gap: 8, maxWidth: 420, marginTop: 12 }}
                      >
                        <label style={{ fontSize: 12, color: "var(--slate)" }}>
                          Amount to refund (up to {peso(remaining)})
                          <input
                            type="number"
                            min="0.01"
                            max={remaining.toFixed(2)}
                            step="0.01"
                            required
                            value={refundAmount}
                            onChange={(event) => setRefundAmount(event.target.value)}
                            style={{ display: "block", width: "100%", marginTop: 4, padding: 9, border: "1px solid #d0d5dd", borderRadius: 8 }}
                          />
                        </label>
                        <label style={{ fontSize: 12, color: "var(--slate)" }}>
                          Reason
                          <textarea
                            required
                            maxLength={500}
                            value={refundReason}
                            onChange={(event) => setRefundReason(event.target.value)}
                            style={{ display: "block", width: "100%", minHeight: 72, marginTop: 4, padding: 9, border: "1px solid #d0d5dd", borderRadius: 8 }}
                          />
                        </label>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button type="submit" disabled={refundSubmitting} className="buy">
                            {refundSubmitting ? "Submitting…" : "Submit request"}
                          </button>
                          <button type="button" onClick={() => setRefundPaymentId(null)} disabled={refundSubmitting} style={{ padding: "8px 14px", border: 0, borderRadius: 999, background: "#f0eade", cursor: "pointer" }}>
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {loading && (
          <p style={{ color: "var(--muted)" }}>Loading your orders…</p>
        )}
        {error && <p style={{ color: "#E5484D" }}>{error}</p>}

        {authRequired && (
          <div
            style={{
              background: "#fff",
              border: "1px solid #f0eade",
              borderRadius: 16,
              padding: 32,
              textAlign: "center",
            }}
          >
            <p style={{ color: "var(--slate)", marginBottom: 16 }}>
              Please log in to see your orders.
            </p>
            <Link
              to="/login"
              className="buy"
              style={{ display: "inline-block", textDecoration: "none" }}
            >
              Go to Login
            </Link>
          </div>
        )}

        {!loading && !error && !authRequired && orders.length === 0 && (
          <div
            style={{
              background: "#fff",
              border: "1px solid #f0eade",
              borderRadius: 16,
              padding: 32,
              textAlign: "center",
            }}
          >
            <p style={{ color: "var(--muted)" }}>
              You have not placed any orders yet.
            </p>
            <Link
              to="/"
              className="buy"
              style={{
                display: "inline-block",
                textDecoration: "none",
                marginTop: 12,
              }}
            >
              Start shopping
            </Link>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {orders.map((order) => {
            const style = STATUS_STYLE[order.status] || STATUS_STYLE.pending;
            return (
              <section
                key={order.id ?? order.order_no}
                style={{
                  background: "#fff",
                  border: "1px solid #f0eade",
                  borderRadius: 16,
                  overflow: "hidden",
                }}
              >
                <header
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 10,
                    padding: "16px 24px",
                    background: "var(--cream)",
                    borderBottom: "1px solid #f0eade",
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontFamily: "'Montserrat', sans-serif",
                        fontWeight: 800,
                        fontSize: 16,
                        color: "var(--slate)",
                      }}
                    >
                      {order.order_no}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>
                      {dateFmt(order.created_at)}
                    </div>
                  </div>
                  <span
                    style={{
                      padding: "5px 14px",
                      borderRadius: 999,
                      fontSize: 12,
                      fontWeight: 700,
                      background: style.bg,
                      color: style.fg,
                    }}
                  >
                    {style.label}
                  </span>
                </header>

                <div style={{ padding: 24 }}>
                  {order.items.map((it, i) => (
                    <div
                      key={
                        it.id ??
                        it.order_item_id ??
                        `${order.id ?? order.order_no}-${it.name}-${i}`
                      }
                      style={{
                        display: "grid",
                        gridTemplateColumns: "56px minmax(0,1fr) auto",
                        gap: 14,
                        alignItems: "center",
                        padding: "10px 0",
                        borderTop: i ? "1px dashed #f0eade" : 0,
                      }}
                    >
                      <div
                        style={{
                          width: 56,
                          height: 56,
                          borderRadius: 10,
                          background: "#f0eade",
                          overflow: "hidden",
                          display: "grid",
                          placeItems: "center",
                        }}
                      >
                        <ItemThumb item={it} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 600,
                            fontSize: 14,
                            color: "var(--slate-d)",
                            overflowWrap: "anywhere",
                          }}
                        >
                          {it.name}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--muted)" }}>
                          {[it.size, it.color].filter(Boolean).join(" · ")}{" "}
                          {it.quantity ? `× ${it.quantity}` : ""}
                        </div>
                      </div>
                      <div
                        style={{
                          fontWeight: 700,
                          color: "var(--slate)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {peso(it.subtotal)}
                      </div>
                    </div>
                  ))}

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
                      gap: 12,
                      marginTop: 16,
                      paddingTop: 16,
                      borderTop: "1px solid #f0eade",
                      fontSize: 13,
                    }}
                  >
                    <div>
                      <span style={{ color: "var(--muted)" }}>Payment: </span>
                      <strong style={{ textTransform: "capitalize" }}>
                        {order.payment_method || "—"}
                      </strong>{" "}
                      ({order.payment_status})
                    </div>
                    <div>
                      <span style={{ color: "var(--muted)" }}>Delivery: </span>
                      <strong style={{ textTransform: "capitalize" }}>
                        {(order.delivery_status || "preparing").replace(
                          /_/g,
                          " ",
                        )}
                      </strong>
                    </div>
                    <div>
                      <span style={{ color: "var(--muted)" }}>Shipping: </span>
                      <strong>
                        {order.shipping_fee > 0
                          ? peso(order.shipping_fee)
                          : "Free"}
                      </strong>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <span style={{ color: "var(--muted)" }}>Total: </span>
                      <strong style={{ color: "var(--orange)" }}>
                        {peso(order.total)}
                      </strong>
                    </div>
                  </div>

                  {CANCELABLE.includes(order.status) &&
                    cancelOpenId === order.id && (
                      <div
                        style={{
                          marginTop: 16,
                          background: "#fbf9f4",
                          border: "1px solid #f0eade",
                          borderRadius: 12,
                          padding: 14,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 13,
                            color: "var(--slate-d)",
                            marginBottom: 10,
                          }}
                        >
                          Cancel this order? Reserved stock goes back to the
                          seller and any amount paid is marked for refund.
                        </div>
                        <div
                          style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
                        >
                          <button
                            type="button"
                            disabled={cancellingId === order.id}
                            onClick={() => handleCancel(order)}
                            style={{
                              background: "#E5484D",
                              color: "#fff",
                              border: 0,
                              fontWeight: 700,
                              fontSize: 13,
                              padding: "8px 18px",
                              borderRadius: 999,
                              cursor: "pointer",
                            }}
                          >
                            {cancellingId === order.id
                              ? "Cancelling…"
                              : "Yes, cancel order"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setCancelOpenId(null)}
                            style={{
                              padding: "8px 18px",
                              background: "#f0eade",
                              border: 0,
                              borderRadius: 999,
                              fontSize: 13,
                              fontWeight: 600,
                              color: "var(--slate)",
                              cursor: "pointer",
                            }}
                          >
                            Keep order
                          </button>
                        </div>
                      </div>
                    )}

                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      justifyContent: "flex-end",
                      flexWrap: "wrap",
                      alignItems: "center",
                      marginTop: 16,
                    }}
                  >
                    {CANCELABLE.includes(order.status) &&
                      cancelOpenId !== order.id && (
                        <button
                          type="button"
                          onClick={() => setCancelOpenId(order.id)}
                          style={{
                            background: "#fff",
                            border: "1px solid #E5484D",
                            color: "#E5484D",
                            fontWeight: 700,
                            fontSize: 13,
                            padding: "8px 18px",
                            borderRadius: 999,
                            cursor: "pointer",
                            marginRight: "auto",
                          }}
                        >
                          Cancel order
                        </button>
                      )}
                    <Link
                      to="/delivery-status"
                      className="buy"
                      style={{
                        textDecoration: "none",
                        background: "var(--slate)",
                      }}
                    >
                      Track delivery
                    </Link>
                    <Link
                      to="/"
                      className="buy"
                      style={{ textDecoration: "none" }}
                    >
                      Buy again
                    </Link>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      </main>
      <Footer />
    </>
  );
}
