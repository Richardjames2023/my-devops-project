"use client";

import { useCallback, useEffect, useState } from "react";
import { AxiosError } from "axios";
import { Check, ChevronLeft, ChevronRight, LogIn, LogOut, RefreshCw, ShieldAlert, Star, X } from "lucide-react";
import { apiClient } from "@/lib/api/client";

type StaffSession = { accessToken: string; refreshToken: string; staff: { id: string; email: string; firstName: string; lastName: string; permissions: string[] } };
type PendingReview = {
  id: string; rating: number; title: string | null; comment: string; createdAt: string;
  product: { id: string; name: string; slug: string };
  user: { id: string; firstName: string; lastName: string; email: string };
  orderItem: { id: string; order: { id: string; orderNumber: string } };
};
type PendingResponse = { reviews: PendingReview[]; pagination: { page: number; limit: number; total: number; totalPages: number } };
const formatDate = (value: string) => new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
const errorMessage = (cause: unknown) => {
  const error = cause as AxiosError<{message?:string}>;
  return error.response?.data?.message ?? (cause instanceof Error ? cause.message : "The request could not be completed.");
};

export default function AdminReviewsPage() {
  const [session, setSession] = useState<StaffSession | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [reviews, setReviews] = useState<PendingReview[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const staffRequest = useCallback(async <T,>(path: string, method = "GET", body?: unknown): Promise<T> => {
    if (!session) throw new Error("Sign in with your staff account to continue.");
    const send = (token: string) => apiClient.request<T>({
      url: path, method, data: body,
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    });
    try {
      return (await send(session.accessToken)).data;
    } catch (cause) {
      const status = (cause as AxiosError).response?.status;
      if (status !== 401) throw cause;
      const refreshed = await apiClient.post<{accessToken:string;refreshToken:string}>("/staff-auth/refresh", {refreshToken:session.refreshToken});
      const nextSession = {...session, accessToken:refreshed.data.accessToken, refreshToken:refreshed.data.refreshToken};
      setSession(nextSession);
      return (await (async () => {
        const response = await apiClient.request<T>({
          url:path, method, data:body,
          headers:{Authorization:`Bearer ${nextSession.accessToken}`,...(body===undefined?{}:{"Content-Type":"application/json"})},
        });
        return response.data;
      })());
    }
  }, [session]);

  const loadReviews = useCallback(async (targetPage: number) => {
    if (!session) return;
    setLoading(true);
    setError("");
    try {
      const result = await staffRequest<PendingResponse>(`/reviews/admin/pending?page=${targetPage}&limit=20`);
      setReviews(result.reviews ?? []);
      setTotal(result.pagination?.total ?? 0);
      setTotalPages(Math.max(1, result.pagination?.totalPages ?? 1));
      setPage(targetPage);
    } catch (cause) {
      const status = (cause as AxiosError).response?.status;
      setError(status === 403
        ? "Access denied. Your staff account does not have the products.manage permission."
        : errorMessage(cause));
      setReviews([]);
    } finally {
      setLoading(false);
    }
  }, [session, staffRequest]);

  useEffect(() => { if (session) void loadReviews(1); }, [session?.accessToken]); // load once after staff sign-in

  const signIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loggingIn) return;
    setLoggingIn(true);
    setError("");
    try {
      const response = await apiClient.post<StaffSession>("/staff-auth/login", {email:email.trim(),password});
      setSession(response.data);
      setPassword("");
      if (!response.data.staff.permissions.includes("products.manage")) {
        setError("This staff account does not have the products.manage permission. Ask an authorized administrator to assign the permission.");
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoggingIn(false);
    }
  };

  const signOut = () => {
    setSession(null); setReviews([]); setTotal(0); setPage(1); setNotice(""); setError("");
  };

  const moderate = async (review: PendingReview, status: "APPROVED" | "REJECTED") => {
    if (busyId) return;
    setBusyId(review.id); setError(""); setNotice("");
    try {
      await staffRequest(`/reviews/${review.id}/moderation`, "PATCH", {status});
      setNotice(status === "APPROVED" ? `Review for ${review.product.name} approved and published.` : `Review for ${review.product.name} rejected.`);
      await loadReviews(page);
    } catch (cause) {
      const statusCode = (cause as AxiosError).response?.status;
      setError(statusCode === 403 ? "Access denied. Your account does not have the products.manage permission." : errorMessage(cause));
    } finally { setBusyId(null); }
  };

  if (!session) {
    return (
      <main className="admin-reviews-page admin-reviews-login">
        <div className="admin-reviews-login-card">
          <span className="admin-reviews-eyebrow">STAFF ACCESS</span>
          <div className="admin-reviews-login-icon"><ShieldAlert size={23}/></div>
          <h1>Review moderation</h1>
          <p>Sign in with an active staff account that has product-management permission.</p>
          {error && <div className="admin-reviews-error" role="alert"><ShieldAlert size={18}/>{error}</div>}
          <form onSubmit={signIn}>
            <label>Staff email<input type="email" autoComplete="username" required value={email} onChange={event=>setEmail(event.target.value)}/></label>
            <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={event=>setPassword(event.target.value)}/></label>
            <button type="submit" disabled={loggingIn}><LogIn size={16}/>{loggingIn?"Signing in…":"Sign in to moderate"}</button>
          </form>
          <small>Staff access is checked by the backend on every moderation request. Session tokens remain in memory and are not written to browser storage.</small>
        </div>
      </main>
    );
  }

  return (
    <main className="admin-reviews-page">
      <header className="admin-reviews-header">
        <div>
          <span className="admin-reviews-eyebrow">CATALOGUE MANAGEMENT</span>
          <h1>Product reviews</h1>
          <p>Signed in as {session.staff.firstName} {session.staff.lastName} · {session.staff.email}</p>
        </div>
        <div className="admin-reviews-header-actions">
          <button type="button" className="admin-reviews-refresh" onClick={() => void loadReviews(page)} disabled={loading}><RefreshCw size={16}/>{loading?"Refreshing…":"Refresh"}</button>
          <button type="button" className="admin-reviews-refresh" onClick={signOut}><LogOut size={16}/> Sign out</button>
        </div>
      </header>
      <section className="admin-reviews-summary" aria-label="Pending review summary">
        <div><span>Awaiting moderation</span><strong>{total}</strong></div>
        <p>Only approved reviews are visible to shoppers. Your moderation actions are authorized by the backend.</p>
      </section>
      {notice && <p className="admin-reviews-notice" role="status">{notice}</p>}
      {error && <div className="admin-reviews-error" role="alert"><ShieldAlert size={19}/><span>{error}</span></div>}
      {loading ? <div className="admin-reviews-empty">Loading pending reviews…</div>
        : reviews.length === 0 && !error ? <div className="admin-reviews-empty"><Star size={26}/><strong>No pending reviews</strong><span>New customer submissions will appear here.</span></div>
        : <div className="admin-reviews-list">{reviews.map(review=>(
          <article className="admin-review-card" key={review.id}>
            <div className="admin-review-card__top">
              <div><strong>{review.product.name}</strong><span>Order {review.orderItem.order.orderNumber} · Submitted {formatDate(review.createdAt)}</span></div>
              <span className="admin-review-rating" aria-label={`${review.rating} out of 5 stars`}>{review.rating}/5 <span aria-hidden="true">{"★".repeat(review.rating)}{"☆".repeat(5-review.rating)}</span></span>
            </div>
            <div className="admin-review-customer"><strong>{review.user.firstName} {review.user.lastName}</strong><span>{review.user.email}</span></div>
            {review.title && <h2>{review.title}</h2>}
            <p className="admin-review-comment">{review.comment}</p>
            <div className="admin-review-actions">
              <button type="button" onClick={()=>void moderate(review,"APPROVED")} disabled={busyId!==null}><Check size={16}/>{busyId===review.id?"Saving…":"Approve"}</button>
              <button type="button" className="is-reject" onClick={()=>void moderate(review,"REJECTED")} disabled={busyId!==null}><X size={16}/>Reject</button>
            </div>
          </article>
        ))}</div>}
      <footer className="admin-reviews-pagination">
        <span>{total===0?"No reviews to display":`Page ${page} of ${totalPages} · ${total} pending reviews`}</span>
        <div>
          <button type="button" onClick={()=>void loadReviews(page-1)} disabled={loading||page<=1}><ChevronLeft size={16}/>Previous</button>
          <button type="button" onClick={()=>void loadReviews(page+1)} disabled={loading||page>=totalPages}>Next<ChevronRight size={16}/></button>
        </div>
      </footer>
    </main>
  );
}
