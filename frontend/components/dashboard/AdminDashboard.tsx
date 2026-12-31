"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { motion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import type {
  AdminShopRequestDetail,
  AdminShopRequestListResponse,
  AdminShopRequestQueueItem,
  ApiError,
  ShopRequestStatus,
} from "@/lib/api/types";
import { getShopPhotoProxyUrl } from "@/lib/api/shops";

type StatusFilter = "" | ShopRequestStatus;

export function AdminDashboard() {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("Pending");
  const [page, setPage] = useState(1);
  const [queue, setQueue] = useState<AdminShopRequestListResponse | null>(null);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [queueError, setQueueError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminShopRequestDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [rejectReason, setRejectReason] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const loadQueue = useCallback(async () => {
    setLoadingQueue(true);
    setQueueError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set("status", statusFilter);
      qs.set("page", String(page));
      qs.set("pageSize", "20");

      const res = await fetch(`/api/admin/shop-requests?${qs.toString()}`, {
        cache: "no-store",
      });
      const payload = (await res.json()) as AdminShopRequestListResponse & {
        error?: ApiError;
      };
      if (!res.ok) {
        setQueueError(
          payload?.error?.message ?? "Unable to load admin review queue."
        );
        setQueue(null);
        return;
      }
      setQueue(payload);
    } catch {
      setQueueError("Unable to reach the admin review endpoint.");
    } finally {
      setLoadingQueue(false);
    }
  }, [statusFilter, page]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  async function inspectRequest(requestId: string) {
    setSelectedId(requestId);
    setLoadingDetail(true);
    setActionFeedback(null);
    setRejectReason("");
    try {
      const res = await fetch(
        `/api/admin/shop-requests/${encodeURIComponent(requestId)}`,
        { cache: "no-store" }
      );
      const payload = (await res.json()) as AdminShopRequestDetail & {
        error?: ApiError;
      };
      if (res.ok) {
        setDetail(payload);
      } else {
        setActionFeedback({
          type: "error",
          message: payload?.error?.message ?? "Unable to load request details.",
        });
      }
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleApprove() {
    if (!detail) return;
    setActionLoading(true);
    setActionFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/shop-requests/${encodeURIComponent(detail.id)}/approve`,
        { method: "POST" }
      );
      const payload = (await res.json()) as AdminShopRequestDetail & {
        error?: ApiError;
      };

      if (!res.ok) {
        const message =
          res.status === 409
            ? "Cannot approve: the single MVP pilot slot (pilot-1) is already occupied by an existing approved shop, or this request has already been decided."
            : payload?.error?.message ?? "Unable to approve this request.";
        setActionFeedback({
          type: "error",
          message,
        });
        return;
      }

      setDetail(payload);
      setActionFeedback({
        type: "success",
        message: `Approved! Created shop ID: ${payload.approvedShopId ?? "linked"}`,
      });
      loadQueue();
    } finally {
      setActionLoading(false);
    }
  }

  async function handleReject(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setActionFeedback({
        type: "error",
        message: "A non-blank rejection reason is required.",
      });
      return;
    }

    setActionLoading(true);
    setActionFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/shop-requests/${encodeURIComponent(detail.id)}/reject`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: trimmed }),
        }
      );
      const payload = (await res.json()) as AdminShopRequestDetail & {
        error?: ApiError;
      };

      if (!res.ok) {
        setActionFeedback({
          type: "error",
          message: payload?.error?.message ?? "Unable to reject this request.",
        });
        return;
      }

      setDetail(payload);
      setRejectReason("");
      setActionFeedback({
        type: "success",
        message: "Request rejected with feedback sent to the owner.",
      });
      loadQueue();
    } finally {
      setActionLoading(false);
    }
  }

  function renderStatusBadge(status: ShopRequestStatus) {
    if (status === "Approved") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-forest px-2.5 py-0.5 font-mono text-[10px] tracking-[0.1em] text-cream uppercase">
          <CheckCircle2 className="h-3 w-3" /> Approved
        </span>
      );
    }
    if (status === "Rejected") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-900/12 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.1em] text-red-900 uppercase">
          <XCircle className="h-3 w-3" /> Rejected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-800/15 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.1em] text-amber-900 uppercase">
        <Clock className="h-3 w-3" /> Pending
      </span>
    );
  }

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          {
            label: "Total in Filter",
            value: String(queue?.totalCount ?? 0),
          },
          {
            label: "Current Filter",
            value: statusFilter || "All Requests",
          },
          {
            label: "Inspected Photos",
            value: String(detail?.photos.length ?? 0),
          },
        ].map((stat, i) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: i * 0.06 }}
            className="border border-charcoal/12 bg-beige/45 px-5 py-4"
          >
            <p className="font-mono text-[11px] tracking-[0.14em] text-stone uppercase">
              {stat.label}
            </p>
            <p className="mt-1.5 text-2xl font-semibold tracking-tight text-charcoal">
              {stat.value}
            </p>
          </motion.div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-y border-charcoal/12 py-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { label: "Pending", value: "Pending" },
              { label: "Approved", value: "Approved" },
              { label: "Rejected", value: "Rejected" },
              { label: "All Requests", value: "" },
            ] as const
          ).map((tab) => {
            const isActive = statusFilter === tab.value;
            return (
              <button
                key={tab.label}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.value);
                  setPage(1);
                }}
                className={`relative rounded-full px-4 py-2 font-mono text-[11px] tracking-[0.12em] uppercase transition-colors ${
                  isActive
                    ? "text-cream"
                    : "border border-charcoal/15 text-stone hover:border-charcoal/35 hover:text-charcoal"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="admin-status-pill"
                    transition={{ type: "spring", stiffness: 360, damping: 30 }}
                    className="absolute inset-0 rounded-full bg-forest"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={loadQueue}
          disabled={loadingQueue}
          className="inline-flex items-center gap-1.5 rounded-full border border-charcoal/15 px-4 py-2 font-mono text-[11px] tracking-[0.12em] text-forest uppercase hover:border-forest disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loadingQueue ? "animate-spin" : ""}`}
          />
          <span>Refresh Queue</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <h2 className="font-mono text-xs tracking-[0.16em] text-olive uppercase">
            Review Queue
          </h2>

          {loadingQueue ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse border border-charcoal/10 bg-beige/50"
                />
              ))}
            </div>
          ) : queueError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 border border-red-800/25 bg-red-950/5 p-4 text-sm text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{queueError}</span>
            </div>
          ) : !queue || queue.items.length === 0 ? (
            <div className="border border-charcoal/12 bg-beige/40 p-8 text-center text-sm text-stone">
              No shop requests in this status filter.
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {queue.items.map((item: AdminShopRequestQueueItem) => {
                  const active = selectedId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => inspectRequest(item.id)}
                      className={`w-full border p-5 text-left transition-all ${
                        active
                          ? "border-forest bg-beige/80"
                          : "border-charcoal/12 bg-beige/35 hover:border-charcoal/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-semibold text-charcoal">
                          {item.shopName}
                        </h3>
                        {renderStatusBadge(item.status)}
                      </div>
                      <p className="mt-2 font-mono text-xs text-stone">
                        Photos: {item.photoCount} · Owner: {item.ownerId}
                      </p>
                    </button>
                  );
                })}
              </div>

              {queue.totalPages > 1 && (
                <div className="flex items-center justify-between pt-2">
                  <span className="font-mono text-xs text-stone">
                    Page {queue.page} / {queue.totalPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="rounded-full border border-charcoal/20 p-2 disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={page >= queue.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="rounded-full border border-charcoal/20 p-2 disabled:opacity-40"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="lg:col-span-7">
          <h2 className="font-mono text-xs tracking-[0.16em] text-olive uppercase">
            Request Inspection &amp; Decision
          </h2>

          {!selectedId ? (
            <div className="mt-4 border border-charcoal/12 bg-beige/35 p-12 text-center text-sm text-stone">
              Select a shop request from the queue to inspect photos, address,
              and approve or reject.
            </div>
          ) : loadingDetail ? (
            <div className="mt-4 border border-charcoal/12 bg-beige/40 p-12 text-center font-mono text-xs text-stone uppercase">
              Loading request details...
            </div>
          ) : detail ? (
            <motion.div
              key={detail.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-4 space-y-6 border border-charcoal/12 bg-beige/45 p-6 sm:p-8"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-charcoal/10 pb-5">
                <div>
                  <h3 className="text-2xl font-semibold text-charcoal">
                    {detail.shopName}
                  </h3>
                  <p className="mt-1 font-mono text-xs text-stone">
                    Request ID: {detail.id}
                  </p>
                </div>
                {renderStatusBadge(detail.status)}
              </div>

              {actionFeedback && (
                <div
                  role={actionFeedback.type === "error" ? "alert" : "status"}
                  className={`flex items-start gap-2.5 border p-4 text-sm ${
                    actionFeedback.type === "error"
                      ? "border-red-800/25 bg-red-950/5 text-red-900"
                      : "border-forest/25 bg-forest/10 text-forest"
                  }`}
                >
                  {actionFeedback.type === "error" ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <span>{actionFeedback.message}</span>
                </div>
              )}

              <p className="text-sm leading-relaxed text-stone">
                {detail.description}
              </p>

              <div className="grid grid-cols-1 gap-4 border-y border-charcoal/10 py-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="font-mono text-[11px] tracking-wider text-stone uppercase">
                    Address
                  </p>
                  <p className="mt-1 text-charcoal">
                    {detail.address.street}, {detail.address.city},{" "}
                    {detail.address.state} {detail.address.postalCode},{" "}
                    {detail.address.country}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[11px] tracking-wider text-stone uppercase">
                    Contact Number
                  </p>
                  <p className="mt-1 font-mono text-charcoal">
                    {detail.contactNumber}
                  </p>
                </div>
              </div>

              <div>
                <p className="font-mono text-xs tracking-[0.14em] text-charcoal uppercase">
                  Submitted Photos ({detail.photos.length})
                </p>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {detail.photos.map((photo) => (
                    <div
                      key={photo.assetId}
                      className="border border-charcoal/12 bg-cream"
                    >
                      <div className="relative aspect-[4/3] w-full bg-sand">
                        <Image
                          src={getShopPhotoProxyUrl(photo.assetId)}
                          alt={photo.originalFileName}
                          fill
                          unoptimized
                          className="object-cover"
                        />
                      </div>
                      <div className="px-3 py-2 font-mono text-[11px] text-stone">
                        <p className="truncate text-charcoal">
                          {photo.originalFileName}
                        </p>
                        <p>
                          {photo.contentType} ·{" "}
                          {Math.round(photo.sizeBytes / 1024)} KB
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {detail.status === "Rejected" && detail.rejectionReason && (
                <div className="border border-red-800/20 bg-red-950/5 p-4 text-sm text-red-900">
                  <p className="font-mono text-[11px] uppercase">
                    Rejection Reason
                  </p>
                  <p className="mt-1">{detail.rejectionReason}</p>
                </div>
              )}

              {detail.status === "Approved" && detail.approvedShopId && (
                <div className="border border-forest/25 bg-forest/10 p-4 text-sm text-forest">
                  Approved Shop ID:{" "}
                  <span className="font-mono font-semibold">
                    {detail.approvedShopId}
                  </span>
                </div>
              )}

              {detail.status === "Pending" && (
                <div className="space-y-5 border-t border-charcoal/12 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-charcoal">
                        Approve Pilot Shop
                      </p>
                      <p className="text-xs text-stone">
                        Reserves the single MVP pilot slot (pilot-1). Returns
                        409 if already occupied.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleApprove}
                      disabled={actionLoading}
                      className="rounded-full bg-forest px-6 py-3 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-forest-dark disabled:opacity-50"
                    >
                      {actionLoading ? "Processing..." : "Approve Request"}
                    </button>
                  </div>

                  <form
                    onSubmit={handleReject}
                    className="space-y-3 border-t border-charcoal/10 pt-5"
                  >
                    <label
                      htmlFor="reject-reason"
                      className="block font-mono text-xs tracking-[0.14em] text-charcoal uppercase"
                    >
                      Or Reject with Mandatory Reason
                    </label>
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <input
                        id="reject-reason"
                        type="text"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="e.g., Please provide a clearer storefront photo."
                        className="flex-1 border border-charcoal/15 bg-cream px-4 py-3 text-sm text-charcoal focus:border-forest focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={actionLoading}
                        className="rounded-full border border-red-800/40 px-6 py-3 text-xs font-semibold tracking-[0.14em] text-red-900 uppercase transition-colors hover:bg-red-900 hover:text-cream disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </motion.div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
