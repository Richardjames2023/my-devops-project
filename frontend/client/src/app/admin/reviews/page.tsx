"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, RefreshCw, ShieldAlert, Star, X } from "lucide-react";
import { ApiError, apiRequest, restoreAuthSession } from "@/lib/api/client";

type PendingReview = {
  id: string;
  rating: number;
  title: string | null;
  comment: string;
  createdAt: string;
  product: { id: string; name: string; slug: string };
  user: { id: string; firstName: string; lastName: string; email: string };
  orderItem: { id: string; order: { id: string; orderNumber: string } };
};
type PendingResponse = {
  reviews: PendingReview[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
};

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));

export default function AdminReviewsPage() {
  const [reviews, setReviews] = useState<PendingReview[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadReviews = useCallback(async (targetPage = page) => {
    setLoading(true);
    setError("");
    try {
      if (!(await restoreAuthSession())) {
        setError("Your staff session is not available. Sign in to the staff account with product-management access, then return here.");
        setReviews([]);
        return;
      }
      const result = await apiRequest<PendingResponse>(`/reviews/admin/pending?page=${targetPage}&limit=20`, { authenticated: true });
      setReviews(result.reviews ?? []);
      setTotal(result.pagination?.total ?? 0);
      setTotalPages(Math.max(1, result.pagination?.totalPages ?? 1));
      setPage(targetPage);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) {
        setError("Access denied. Your signed-in account does not have the products.manage permission.");
      } else if (cause instanceof ApiError && cause.status === 401) {
        setError("Your staff session has expired. Sign in again and return to this page.");
      } else {
        setError(cause instanceof Error ? cause.message : "Could not load pending reviews.");
      }
      setReviews([]);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { void loadReviews(1); }, [loadReviews]);

  const moderate = async (review: PendingReview, status: "APPROVED" | "REJECTED") => {
    if (busyId) return;
    setBusyId(review.id);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/reviews/${review.id}/moderation`, {
        method: "PATCH",
        authenticated: true,
        body: { status },
      });
      setNotice(status === "APPROVED"
        ? `Review for ${review.product.name} approved and published.`
        : `Review for ${review.product.name} rejected.`);
      await loadReviews(page);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) {
        setError("Access denied. Your account does not have the products.manage permission.");
      } else {
        setError(cause instanceof Error ? cause.message : "Could not update this review.");
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="admin-reviews-page">
      <header className="admin-reviews-header">
        <div>
          <span className="admin-reviews-eyebrow">CATALOGUE MANAGEMENT</span>
          <h1>Product reviews</h1>
          <p>Review customer feedback before it appears on the storefront.</p>
        </div>
        <button type="button" className="admin-reviews-refresh" onClick={() => void loadReviews(page)} disabled={loading}>
          <RefreshCw size={16} className={loading ? "admin-reviews-spin" : ""} /> Refresh
        </button>
      </header>

      <section className="admin-reviews-summary" aria-label="Pending review summary">
        <div><span>Awaiting moderation</span><strong>{total}</strong></div>
        <p>Only approved reviews are visible to shoppers. Moderation is enforced by the backend products.manage permission.</p>
      </section>

      {notice && <p className="admin-reviews-notice" role="status">{notice}</p>}
      {error && <div className="admin-reviews-error" role="alert"><ShieldAlert size={19} /><span>{error}</span></div>}

      {loading ? <div className="admin-reviews-empty">Loading pending reviews…</div>
        : reviews.length === 0 && !error ? <div className="admin-reviews-empty"><Star size={26} /><strong>No pending reviews</strong><span>New customer submissions will appear here.</span></div>
        : <div className="admin-reviews-list">
          {reviews.map((review) => (
            <article className="admin-review-card" key={review.id}>
              <div className="admin-review-card__top">
                <div>
                  <strong>{review.product.name}</strong>
                  <span>Order {review.orderItem.order.orderNumber} · Submitted {formatDate(review.createdAt)}</span>
                </div>
                <span className="admin-review-rating" aria-label={`${review.rating} out of 5 stars`}>{review.rating}/5 <span aria-hidden="true">{"★".repeat(review.rating)}{"☆".repeat(5-review.rating)}</span></span>
              </div>
              <div className="admin-review-customer">
                <strong>{review.user.firstName} {review.user.lastName}</strong>
                <span>{review.user.email}</span>
              </div>
              {review.title && <h2>{review.title}</h2>}
              <p className="admin-review-comment">{review.comment}</p>
              <div className="admin-review-actions">
                <button type="button" onClick={() => void moderate(review, "APPROVED")} disabled={busyId !== null}>
                  <Check size={16} /> {busyId === review.id ? "Saving…" : "Approve"}
                </button>
                <button type="button" className="is-reject" onClick={() => void moderate(review, "REJECTED")} disabled={busyId !== null}>
                  <X size={16} /> Reject
                </button>
              </div>
            </article>
          ))}
        </div>}

      <footer className="admin-reviews-pagination">
        <span>{total === 0 ? "No reviews to display" : `Page ${page} of ${totalPages} · ${total} pending reviews`}</span>
        <div>
          <button type="button" onClick={() => void loadReviews(page - 1)} disabled={loading || page <= 1}><ChevronLeft size={16} /> Previous</button>
          <button type="button" onClick={() => void loadReviews(page + 1)} disabled={loading || page >= totalPages}>Next <ChevronRight size={16} /></button>
        </div>
      </footer>
    </main>
  );
}
