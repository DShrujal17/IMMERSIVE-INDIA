"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { motion } from "framer-motion";
import {
  AlertCircle,
  Box,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe,
  RefreshCw,
  ShieldAlert,
  Upload,
  XCircle,
} from "lucide-react";
import type {
  AdminShopRequestDetail,
  AdminShopRequestListResponse,
  AdminShopRequestQueueItem,
  ApiError,
  PublishShopResponse,
  ShopRequestStatus,
  ShopSceneResponse,
} from "@/lib/api/types";
import { getShopPhotoProxyUrl } from "@/lib/api/shops";
import { ShopGlbPreview } from "@/components/three/ShopGlbPreview";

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

  const [sceneData, setSceneData] = useState<ShopSceneResponse | null>(null);
  const [sceneLoading, setSceneLoading] = useState(false);
  const [glbFile, setGlbFile] = useState<File | null>(null);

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

  async function loadRequestScene(requestId: string) {
    setSceneLoading(true);
    try {
      const res = await fetch(
        `/api/admin/shop-requests/${encodeURIComponent(requestId)}/scene`,
        { cache: "no-store" }
      );
      if (res.ok) {
        setSceneData((await res.json()) as ShopSceneResponse);
      } else {
        setSceneData(null);
      }
    } finally {
      setSceneLoading(false);
    }
  }

  async function inspectRequest(requestId: string) {
    setSelectedId(requestId);
    setLoadingDetail(true);
    setActionFeedback(null);
    setRejectReason("");
    setSceneData(null);
    setGlbFile(null);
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
        if (payload.status === "Accepted" || payload.approvedShopId) {
          void loadRequestScene(payload.id);
        }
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

  async function handleReconstructShop() {
    if (!detail) return;
    const url =
      detail.status === "Accepted"
        ? `/api/admin/shop-requests/${encodeURIComponent(detail.id)}/reconstruct`
        : detail.approvedShopId
          ? `/api/admin/shops/${encodeURIComponent(detail.approvedShopId)}/reconstruct`
          : null;
    if (!url) return;

    setActionLoading(true);
    setActionFeedback(null);
    try {
      const res = await fetch(url, { method: "POST" });
      const payload = (await res.json()) as ShopSceneResponse & { error?: ApiError };
      if (!res.ok) {
        setActionFeedback({
          type: "error",
          message: payload?.error?.message ?? "3D reconstruction failed. You can upload a .glb file directly.",
        });
        return;
      }
      setSceneData(payload);
      setActionFeedback({
        type: "success",
        message: `3D shop model v${payload.activeVersion} generated (${payload.engine}). Preview below, then assign to the owner.`,
      });
    } finally {
      setActionLoading(false);
    }
  }

  async function handleUploadGlb(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !glbFile) return;
    const url =
      detail.status === "Accepted"
        ? `/api/admin/shop-requests/${encodeURIComponent(detail.id)}/assets`
        : detail.approvedShopId
          ? `/api/admin/shops/${encodeURIComponent(detail.approvedShopId)}/assets`
          : null;
    if (!url) return;

    setActionLoading(true);
    setActionFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", glbFile);
      const res = await fetch(url, { method: "POST", body: formData });
      const payload = (await res.json()) as ShopSceneResponse & { error?: ApiError };
      if (!res.ok) {
        setActionFeedback({
          type: "error",
          message: payload?.error?.message ?? "Failed to upload .glb file.",
        });
        return;
      }
      setSceneData(payload);
      setGlbFile(null);
      setActionFeedback({
        type: "success",
        message: `Uploaded .glb model as scene v${payload.activeVersion}.`,
      });
    } finally {
      setActionLoading(false);
    }
  }

  async function handleTogglePublish(publish: boolean) {
    if (!detail?.approvedShopId) return;
    setActionLoading(true);
    setActionFeedback(null);
    try {
      const action = publish ? "publish" : "unpublish";
      const res = await fetch(
        `/api/admin/shops/${encodeURIComponent(detail.approvedShopId)}/${action}`,
        { method: "POST" }
      );
      const payload = (await res.json()) as PublishShopResponse & { error?: ApiError };
      if (!res.ok) {
        setActionFeedback({
          type: "error",
          message: payload?.error?.message ?? `Unable to ${action} 3D shop.`,
        });
        return;
      }
      setSceneData((prev) => (prev ? { ...prev, isPublished: payload.isPublished } : prev));
      setActionFeedback({
        type: "success",
        message: payload.isPublished
          ? "3D shop is now published for customers!"
          : "3D shop has been unpublished.",
      });
    } finally {
      setActionLoading(false);
    }
  }

  async function handleAccept() {
    if (!detail) return;
    setActionLoading(true);
    setActionFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/shop-requests/${encodeURIComponent(detail.id)}/accept`,
        { method: "POST" }
      );
      const payload = (await res.json()) as AdminShopRequestDetail & {
        error?: ApiError;
      };
      if (!res.ok) {
        setActionFeedback({
          type: "error",
          message: payload?.error?.message ?? "Unable to accept this request.",
        });
        return;
      }

      setDetail(payload);
      setActionFeedback({
        type: "success",
        message: "Request accepted! Now generate or upload the 3D shop model below, then assign it to the owner.",
      });
      loadQueue();
    } finally {
      setActionLoading(false);
    }
  }

  async function handleAssign() {
    if (!detail) return;
    setActionLoading(true);
    setActionFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/shop-requests/${encodeURIComponent(detail.id)}/assign`,
        { method: "POST" }
      );
      const payload = (await res.json()) as AdminShopRequestDetail & {
        error?: ApiError;
      };

      if (!res.ok) {
        const message =
          res.status === 409
            ? payload?.error?.message ??
              "Cannot assign: generate a 3D shop model first, or this owner already has an approved shop."
            : payload?.error?.message ?? "Unable to assign this shop.";
        setActionFeedback({
          type: "error",
          message,
        });
        return;
      }

      setDetail(payload);
      setActionFeedback({
        type: "success",
        message: `Assigned! Shop ID ${payload.approvedShopId ?? "linked"} is now live for the owner.`,
      });
      if (payload.id) {
        void loadRequestScene(payload.id);
      }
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
          <CheckCircle2 className="h-3 w-3" /> Assigned
        </span>
      );
    }
    if (status === "Accepted") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-olive/20 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.1em] text-forest uppercase">
          <Box className="h-3 w-3" /> Accepted · 3D Pending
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
              { label: "Accepted (3D)", value: "Accepted" },
              { label: "Assigned", value: "Approved" },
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

              {(detail.status === "Accepted" || (detail.status === "Approved" && detail.approvedShopId)) && (
                <div className="space-y-5 border-t border-charcoal/12 pt-5">
                  {detail.status === "Approved" && detail.approvedShopId ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 border border-forest/25 bg-forest/10 p-4 text-sm text-forest">
                      <div>
                        <p className="font-semibold">
                          Assigned to Requesting Owner
                        </p>
                        <p className="text-xs">
                          Shop ID:{" "}
                          <span className="font-mono font-semibold">
                            {detail.approvedShopId}
                          </span>
                        </p>
                      </div>
                      {sceneData && (
                        <span
                          className={`rounded-full px-3 py-1 font-mono text-[11px] uppercase ${
                            sceneData.isPublished
                              ? "bg-forest text-cream"
                              : "bg-sand text-charcoal"
                          }`}
                        >
                          {sceneData.isPublished ? "3D Published" : "3D Draft"}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 border border-olive/30 bg-sand/50 p-4 text-sm text-charcoal">
                      <div>
                        <p className="font-semibold">
                          Step 2: Create 3D Shop Before Assigning
                        </p>
                        <p className="text-xs text-stone">
                          Generate or upload the 3D shop GLB, preview it below, then click Assign Shop to Owner.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleAssign}
                        disabled={actionLoading || !sceneData}
                        className="rounded-full bg-charcoal px-5 py-2.5 text-xs font-semibold tracking-[0.12em] text-cream uppercase transition-colors hover:bg-forest disabled:opacity-40"
                      >
                        {actionLoading ? "Assigning..." : "Assign Shop to Owner"}
                      </button>
                    </div>
                  )}

                  <div className="space-y-4 border border-charcoal/12 bg-cream p-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h4 className="flex items-center gap-2 text-lg font-semibold text-charcoal">
                          <Box className="h-5 w-5 text-forest" />
                          Create 3D Shop Studio
                        </h4>
                        <p className="text-xs text-stone">
                          Generate a 3D shop GLB from the owner&apos;s photos or upload a ready-made .glb file.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleReconstructShop}
                          disabled={actionLoading}
                          className="rounded-full bg-forest px-5 py-2.5 text-xs font-semibold tracking-[0.12em] text-cream uppercase transition-colors hover:bg-forest-dark disabled:opacity-50"
                        >
                          {actionLoading ? "Generating..." : "Generate 3D Shop"}
                        </button>
                        {detail.status === "Approved" && sceneData && (
                          <button
                            type="button"
                            onClick={() => handleTogglePublish(!sceneData.isPublished)}
                            disabled={actionLoading}
                            className="inline-flex items-center gap-1.5 rounded-full bg-charcoal px-5 py-2.5 text-xs font-semibold tracking-[0.12em] text-cream uppercase transition-colors hover:bg-forest disabled:opacity-50"
                          >
                            <Globe className="h-3.5 w-3.5" />
                            {sceneData.isPublished ? "Unpublish 3D" : "Publish 3D Shop"}
                          </button>
                        )}
                      </div>
                    </div>

                    <form
                      onSubmit={handleUploadGlb}
                      className="flex flex-wrap items-center gap-3 border-t border-charcoal/10 pt-4"
                    >
                      <label className="text-xs font-medium text-charcoal">
                        Backup .GLB Upload:
                      </label>
                      <input
                        type="file"
                        accept=".glb,model/gltf-binary"
                        onChange={(e) => setGlbFile(e.target.files?.[0] ?? null)}
                        className="text-xs text-stone file:mr-3 file:rounded-full file:border file:border-charcoal/20 file:bg-sand file:px-4 file:py-1.5 file:text-xs file:font-medium file:text-charcoal"
                      />
                      <button
                        type="submit"
                        disabled={actionLoading || !glbFile}
                        className="inline-flex items-center gap-1.5 rounded-full border border-charcoal/25 px-4 py-1.5 text-xs font-semibold text-charcoal uppercase transition-colors hover:border-charcoal disabled:opacity-40"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Upload GLB
                      </button>
                    </form>

                    {sceneLoading ? (
                      <p className="font-mono text-xs text-stone">Checking existing 3D scene...</p>
                    ) : sceneData ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between font-mono text-[11px] text-stone">
                          <span>
                            Scene v{sceneData.activeVersion} · Engine: {sceneData.engine}
                          </span>
                          <span>Asset: {sceneData.modelAssetId}</span>
                        </div>
                        <ShopGlbPreview modelUrl={getShopPhotoProxyUrl(sceneData.modelAssetId)} />
                      </div>
                    ) : (
                      <p className="border border-dashed border-charcoal/20 bg-sand/30 p-4 text-center text-xs text-stone">
                        No 3D shop model generated yet. Click &ldquo;Generate 3D Shop&rdquo; or upload a .glb file above.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {detail.status === "Pending" && (
                <div className="space-y-5 border-t border-charcoal/12 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-charcoal">
                        Accept Request to Create 3D Shop
                      </p>
                      <p className="text-xs text-stone">
                        Accepts these photos so you can generate and preview the 3D shop before assigning it to the owner.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAccept}
                      disabled={actionLoading}
                      className="rounded-full bg-forest px-6 py-3 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-forest-dark disabled:opacity-50"
                    >
                      {actionLoading ? "Processing..." : "Accept Request"}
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
