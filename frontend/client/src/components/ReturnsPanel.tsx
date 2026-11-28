"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock3, FileImage, Package, RotateCcw, ShieldCheck, UploadCloud } from "lucide-react";
import { ApiError, apiRequest, hasAuthSession } from "@/lib/api/client";

type OrderItem = {
  id: string;
  productName: string;
  variantName: string | null;
  sku: string | null;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
};

type CustomerOrder = {
  id: string;
  orderNumber: string;
  status: string;
  currency: string;
  totalAmount: number | string;
  createdAt: string;
  items: OrderItem[];
};

type OrdersResponse = { orders: CustomerOrder[] };

type EligibilityItem = {
  orderItemId: string;
  productName: string;
  variantName: string | null;
  sku: string | null;
  orderedQuantity: number;
  deliveredQuantity: number;
  previouslyRequestedOrAcceptedQuantity: number;
  eligibleQuantity: number;
  deliveredAt: string | null;
  returnDeadline: string | null;
  eligible: boolean;
  reason: string | null;
};

type EligibilityResponse = {
  order: { id: string; orderNumber: string; currency: string };
  returnWindowDays: number;
  items: EligibilityItem[];
};

type CreateReturnResponse = {
  returnRequest: { id: string; status: string };
};

type Condition = "UNOPENED" | "USED" | "DAMAGED" | "DEFECTIVE" | "WRONG_ITEM" | "OTHER";

type SelectedItem = {
  quantity: number;
  condition: Condition;
};

const REASONS = [
  "Damaged on arrival",
  "Defective or not working",
  "Wrong item received",
  "Missing parts or accessories",
  "Not as described",
  "Quality not as expected",
  "Changed my mind",
  "Other",
];

const CONDITIONS: Array<{ value: Condition; label: string }> = [
  { value: "UNOPENED", label: "Unopened" },
  { value: "USED", label: "Opened or used" },
  { value: "DAMAGED", label: "Damaged" },
  { value: "DEFECTIVE", label: "Defective" },
  { value: "WRONG_ITEM", label: "Wrong item received" },
  { value: "OTHER", label: "Other" },
];

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const MAX_FILES = 5;

function formatDate(value: string | null): string {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function formatMoney(amount: number | string, currency: string): string {
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: currency || "NGN",
      maximumFractionDigits: 0,
    }).format(Number(amount));
  } catch {
    return String(amount);
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "We could not complete that request. Please try again.";
}

export default function ReturnsPanel() {
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [orderId, setOrderId] = useState("");
  const [eligibility, setEligibility] = useState<EligibilityResponse | null>(null);
  const [selectedItems, setSelectedItems] = useState<Record<string, SelectedItem>>({});
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [loadingEligibility, setLoadingEligibility] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [createdReturnId, setCreatedReturnId] = useState("");
  const [evidenceError, setEvidenceError] = useState("");

  const selectedCount = Object.keys(selectedItems).length;
  const selectedQuantity = useMemo(
    () => Object.values(selectedItems).reduce((total, item) => total + item.quantity, 0),
    [selectedItems],
  );

  const loadOrders = useCallback(async () => {
    if (!hasAuthSession()) {
      setLoadingOrders(false);
      return;
    }
    setLoadingOrders(true);
    setError("");
    try {
      const response = await apiRequest<OrdersResponse>("/orders?page=1&limit=50", {
        authenticated: true,
      });
      setOrders(response.orders ?? []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    if (!orderId || !hasAuthSession()) {
      setLoadingEligibility(false);
      setEligibility(null);
      setSelectedItems({});
      return;
    }

    let active = true;
    setLoadingEligibility(true);
    setError("");
    setSelectedItems({});
    setEligibility(null);

    apiRequest<EligibilityResponse>(`/returns/eligibility/${encodeURIComponent(orderId)}`, {
      authenticated: true,
    })
      .then((response) => {
        if (active) setEligibility(response);
      })
      .catch((err: unknown) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoadingEligibility(false);
      });

    return () => {
      active = false;
    };
  }, [orderId]);

  function toggleItem(item: EligibilityItem, checked: boolean) {
    setSelectedItems((current) => {
      if (!checked) {
        const next = { ...current };
        delete next[item.orderItemId];
        return next;
      }
      return {
        ...current,
        [item.orderItemId]: {
          quantity: 1,
          condition: "OTHER",
        },
      };
    });
    setError("");
  }

  function updateSelectedItem(
    itemId: string,
    patch: Partial<SelectedItem>,
  ) {
    setSelectedItems((current) => ({
      ...current,
      [itemId]: { ...current[itemId], ...patch },
    }));
  }

  function selectFiles(fileList: FileList | null) {
    if (!fileList) return;
    const incoming = Array.from(fileList);
    if (incoming.length > MAX_FILES) {
      setError("You can attach up to five evidence files.");
      return;
    }
    const invalidType = incoming.find((file) => !ALLOWED_TYPES.has(file.type));
    if (invalidType) {
      setError("Use JPEG, PNG, WebP, AVIF, MP4, WebM or QuickTime files.");
      return;
    }
    const oversized = incoming.find((file) => file.size > MAX_FILE_SIZE);
    if (oversized) {
      setError("Each evidence file must be 20 MB or smaller.");
      return;
    }
    setFiles(incoming);
    setError("");
  }

  async function uploadEvidence(returnRequestId: string) {
    if (files.length === 0) return;
    const formData = new FormData();
    files.forEach((file) => formData.append("evidence", file));
    await apiRequest(`/returns/${encodeURIComponent(returnRequestId)}/evidence`, {
      method: "POST",
      body: formData,
      authenticated: true,
    });
    setFiles([]);
    setEvidenceError("");
  }

  async function retryEvidenceUpload() {
    if (!createdReturnId || files.length === 0) return;
    setSubmitting(true);
    setEvidenceError("");
    try {
      await uploadEvidence(createdReturnId);
      setSuccess("Your evidence has been uploaded to the existing return request.");
    } catch (err) {
      setEvidenceError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setEvidenceError("");

    if (!eligibility || !orderId) {
      setError("Choose an order before starting a return request.");
      return;
    }
    if (!reason) {
      setError("Choose the reason for your return.");
      return;
    }
    if (selectedCount === 0) {
      setError("Select at least one eligible item.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        orderId,
        reason,
        ...(description.trim() ? { description: description.trim() } : {}),
        items: Object.entries(selectedItems).map(([orderItemId, item]) => ({
          orderItemId,
          quantity: item.quantity,
          condition: item.condition,
        })),
      };

      const response = await apiRequest<CreateReturnResponse>("/returns", {
        method: "POST",
        body: payload,
        authenticated: true,
      });

      const requestId = response.returnRequest.id;
      setCreatedReturnId(requestId);
      setSuccess("Return request " + requestId + " has been submitted for review.");

      if (files.length > 0) {
        try {
          await uploadEvidence(requestId);
          setSuccess("Your return request and evidence have been submitted successfully.");
        } catch (uploadError) {
          setEvidenceError(errorMessage(uploadError));
        }
      }

      setSelectedItems({});
      setReason("");
      setDescription("");
      setOrderId("");
      setEligibility(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (!hasAuthSession()) {
    return (
      <section className="account-feature-page">
        <h2>Returns &amp; Refunds</h2>
        <p>Start a return for an eligible item from one of your delivered orders.</p>
        <div className="returns-empty-state">
          <ShieldCheck size={30} />
          <strong>Sign in to manage your returns</strong>
          <span>Your orders and return eligibility are private to your customer account.</span>
          <Link className="returns-primary-link" href="/login">Sign in to continue</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="account-feature-page returns-panel">
      <div className="returns-heading">
        <div>
          <h2>Returns &amp; Refunds</h2>
          <p>Choose a delivered order and select the items you would like us to review.</p>
        </div>
        <span className="returns-policy-chip"><Clock3 size={14} /> 7-day return window</span>
      </div>

      <div className="returns-policy-note">
        <ShieldCheck size={19} />
        <p>Submitting a request starts a review. It does not automatically approve a return or issue a refund. Eligibility is checked again when you submit.</p>
      </div>

      {success && (
        <div className="returns-alert returns-alert--success" role="status">
          <CheckCircle2 size={18} />
          <div><strong>Request received</strong><span>{success}</span></div>
        </div>
      )}
      {error && <div className="returns-alert returns-alert--error" role="alert"><AlertCircle size={18}/><span>{error}</span></div>}
      {evidenceError && (
        <div className="returns-alert returns-alert--error" role="alert">
          <AlertCircle size={18}/>
          <div>
            <strong>Your return request was created, but evidence upload needs another attempt.</strong>
            <span>{evidenceError}</span>
            <button type="button" onClick={retryEvidenceUpload} disabled={submitting || files.length === 0}>
              Retry evidence upload
            </button>
          </div>
        </div>
      )}

      {createdReturnId && (
        <div className="returns-reference">
          <span>RETURN REFERENCE</span>
          <strong>{createdReturnId}</strong>
          <small>Keep this reference for your records.</small>
        </div>
      )}

      <form className="returns-form" onSubmit={submitRequest}>
        <label className="returns-field">
          <span>Choose an order</span>
          <select value={orderId} disabled={Boolean(evidenceError)} onChange={(event) => { setOrderId(event.target.value); setSuccess(""); setCreatedReturnId(""); setEvidenceError(""); }}>
            <option value="">Select an order</option>
            {orders.map((order) => (
              <option key={order.id} value={order.id}>
                {order.orderNumber} · {formatDate(order.createdAt)} · {formatMoney(order.totalAmount, order.currency)}
              </option>
            ))}
          </select>
        </label>

        {loadingOrders && <div className="returns-inline-loading">Loading your orders…</div>}
        {!loadingOrders && orders.length === 0 && (
          <div className="returns-empty-inline"><Package size={22}/><span>No orders were found in your account yet.</span></div>
        )}

        {loadingEligibility && <div className="returns-inline-loading">Checking delivered quantities and return eligibility…</div>}

        {eligibility && (
          <div className="returns-items">
            <div className="returns-subheading">
              <div><h3>{eligibility.order.orderNumber}</h3><p>Select eligible products and quantities</p></div>
              <span>{eligibility.returnWindowDays}-day policy</span>
            </div>
            {eligibility.items.map((item) => {
              const selected = selectedItems[item.orderItemId];
              return (
                <article className={"returns-item" + (item.eligible ? "" : " is-ineligible")} key={item.orderItemId}>
                  <label className="returns-item__select">
                    <input
                      type="checkbox"
                      checked={Boolean(selected)}
                      disabled={!item.eligible || submitting}
                      onChange={(event) => toggleItem(item, event.target.checked)}
                    />
                    <span className="returns-item__icon"><Package size={22}/></span>
                    <span className="returns-item__identity">
                      <strong>{item.productName}</strong>
                      {item.variantName && <small>{item.variantName}</small>}
                      <small>Ordered {item.orderedQuantity} · Delivered {item.deliveredQuantity} · Already requested/accepted {item.previouslyRequestedOrAcceptedQuantity} · Eligible now {item.eligibleQuantity}</small>
                      {item.returnDeadline && <small>Return deadline: {formatDate(item.returnDeadline)}</small>}
                      {!item.eligible && <small className="returns-item__reason">{item.reason ?? "This item is not eligible for return."}</small>}
                    </span>
                  </label>
                  {selected && (
                    <div className="returns-item__controls">
                      <label>
                        <span>Quantity</span>
                        <input
                          type="number"
                          min={1}
                          max={item.eligibleQuantity}
                          value={selected.quantity}
                          onChange={(event) => {
                            const quantity = Math.max(1, Math.min(item.eligibleQuantity, Math.floor(Number(event.target.value) || 1)));
                            updateSelectedItem(item.orderItemId, { quantity });
                          }}
                          disabled={submitting}
                        />
                      </label>
                      <label>
                        <span>Item condition</span>
                        <select
                          value={selected.condition}
                          onChange={(event) => updateSelectedItem(item.orderItemId, { condition: event.target.value as Condition })}
                          disabled={submitting}
                        >
                          {CONDITIONS.map((condition) => <option key={condition.value} value={condition.value}>{condition.label}</option>)}
                        </select>
                      </label>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {eligibility && eligibility.items.some((item) => item.eligible) && (
          <>
            <label className="returns-field">
              <span>Why are you returning these items?</span>
              <select value={reason} onChange={(event) => setReason(event.target.value)} required>
                <option value="">Choose a reason</option>
                {REASONS.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
            <label className="returns-field">
              <span>Additional details <small>(optional)</small></span>
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} rows={4} placeholder="Tell us a little more about the issue."/>
              <small>{description.length}/2,000 characters</small>
            </label>
            <label className="returns-upload">
              <UploadCloud size={22}/>
              <span><strong>Add photos or videos <small>(optional)</small></strong><small>Up to 5 files · 20 MB each · JPEG, PNG, WebP, AVIF, MP4, WebM or QuickTime</small></span>
              <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime" onChange={(event) => selectFiles(event.target.files)} disabled={submitting}/>
            </label>
            {files.length > 0 && (
              <div className="returns-file-list">
                {files.map((file) => <span key={file.name + file.size}><FileImage size={14}/>{file.name}</span>)}
                <button type="button" onClick={() => setFiles([])} disabled={submitting}>Remove files</button>
              </div>
            )}
            <div className="returns-submit-row">
              <span>{selectedCount} product{selectedCount === 1 ? "" : "s"} · {selectedQuantity} unit{selectedQuantity === 1 ? "" : "s"} selected</span>
              <button type="submit" disabled={submitting || Boolean(evidenceError) || loadingEligibility || selectedCount === 0 || !reason}>
                <RotateCcw size={16}/>{submitting ? "Submitting…" : "Submit return request"}
              </button>
            </div>
          </>
        )}
      </form>
    </section>
  );
}
