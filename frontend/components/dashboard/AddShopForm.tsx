"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ImagePlus,
  Store,
  Upload,
  X,
} from "lucide-react";
import type {
  ApiError,
  ShopPhotoUploadResponse,
  ShopRequestItem,
} from "@/lib/api/types";
import { getShopPhotoProxyUrl } from "@/lib/api/shops";

const EMPTY_ADDRESS = {
  street: "",
  city: "",
  state: "",
  postalCode: "",
  country: "India",
};

interface AddShopFormProps {
  resubmitRequestId?: string;
}

export function AddShopForm({ resubmitRequestId }: AddShopFormProps) {
  const router = useRouter();

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [uploadedAssetIds, setUploadedAssetIds] = useState<string[]>([]);
  const [photoMessage, setPhotoMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [shopName, setShopName] = useState("");
  const [description, setDescription] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [address, setAddress] = useState(EMPTY_ADDRESS);
  const [rejectionNote, setRejectionNote] = useState<string | null>(null);
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [requestFeedback, setRequestFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Build local thumbnail URLs for selected files before upload
  const localPreviews = useMemo(
    () =>
      selectedFiles.map((file) => ({
        file,
        url: URL.createObjectURL(file),
      })),
    [selectedFiles]
  );

  useEffect(() => {
    return () => {
      for (const item of localPreviews) {
        URL.revokeObjectURL(item.url);
      }
    };
  }, [localPreviews]);

  // If resubmitting a rejected request, prefill its data
  useEffect(() => {
    if (!resubmitRequestId) return;
    let cancelled = false;
    (async () => {
      const res = await fetch(
        `/api/owner/shop-requests/${encodeURIComponent(resubmitRequestId)}`,
        { cache: "no-store" }
      );
      if (!res.ok || cancelled) return;
      const req = (await res.json()) as ShopRequestItem;
      if (cancelled) return;
      setShopName(req.shopName);
      setDescription(req.description);
      setContactNumber(req.contactNumber);
      setAddress(req.address);
      setUploadedAssetIds(req.photoAssetIds);
      setRejectionNote(req.rejectionReason ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [resubmitRequestId]);

  function removeSelectedFile(index: number) {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  }

  async function handlePhotoUpload(e: React.FormEvent) {
    e.preventDefault();
    setPhotoMessage(null);

    if (selectedFiles.length < 1 || selectedFiles.length > 5) {
      setPhotoMessage({
        type: "error",
        text: "Please select between 1 and 5 JPEG or PNG photos.",
      });
      return;
    }

    setUploadingPhotos(true);
    try {
      const formData = new FormData();
      for (const file of selectedFiles) {
        formData.append("Files", file, file.name);
      }

      const res = await fetch("/api/owner/shop-photos", {
        method: "POST",
        body: formData,
      });

      const payload = (await res.json()) as ShopPhotoUploadResponse & {
        error?: ApiError;
      };

      if (!res.ok) {
        setPhotoMessage({
          type: "error",
          text: payload?.error?.message ?? "Failed to upload shop photos.",
        });
        return;
      }

      const newIds = payload.assets.map((a) => a.assetId);
      setUploadedAssetIds((prev) => [...prev, ...newIds]);
      setSelectedFiles([]);
      setPhotoMessage({
        type: "success",
        text: `Uploaded ${newIds.length} photo(s) successfully.`,
      });
    } catch {
      setPhotoMessage({
        type: "error",
        text: "Unable to reach the photo upload service.",
      });
    } finally {
      setUploadingPhotos(false);
    }
  }

  async function handleSubmitRequest(e: React.FormEvent) {
    e.preventDefault();
    setRequestFeedback(null);

    if (uploadedAssetIds.length === 0) {
      setRequestFeedback({
        type: "error",
        text: "Please upload at least one storefront photo in Step 1 first.",
      });
      return;
    }

    setSubmittingRequest(true);
    try {
      const url = resubmitRequestId
        ? `/api/owner/shop-requests/${encodeURIComponent(resubmitRequestId)}/resubmit`
        : "/api/owner/shop-requests";
      const method = resubmitRequestId ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopName: shopName.trim(),
          description: description.trim(),
          contactNumber: contactNumber.trim(),
          address,
          photoAssetIds: uploadedAssetIds,
        }),
      });

      const payload = (await res.json()) as ShopRequestItem & {
        error?: ApiError;
      };

      if (!res.ok) {
        setRequestFeedback({
          type: "error",
          text: payload?.error?.message ?? "Unable to submit shop request.",
        });
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setRequestFeedback({
        type: "error",
        text: "Unable to reach the shop request endpoint.",
      });
    } finally {
      setSubmittingRequest(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 font-mono text-xs tracking-[0.12em] text-forest uppercase hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </Link>
      </div>

      {rejectionNote && (
        <div className="border border-red-800/25 bg-red-950/5 p-5 text-sm text-red-900">
          <p className="font-mono text-xs tracking-[0.14em] uppercase">
            Admin Note — Please Fix &amp; Resubmit
          </p>
          <p className="mt-1.5">{rejectionNote}</p>
        </div>
      )}

      {/* Step 1: Upload Storefront Photos */}
      <div className="border border-charcoal/12 bg-beige/45 p-6 sm:p-8">
        <div className="flex items-center gap-2.5">
          <ImagePlus className="h-5 w-5 text-forest" />
          <h2 className="text-xl font-semibold text-charcoal">
            1. Upload Storefront Photos
          </h2>
        </div>
        <p className="mt-1.5 text-sm text-stone">
          Select 1–5 JPEG or PNG photos (max 5 MiB each). Preview your selected
          photos below, then upload them before submitting your shop.
        </p>

        {photoMessage && (
          <div
            role={photoMessage.type === "error" ? "alert" : "status"}
            className={`mt-4 flex items-start gap-2 border p-3.5 text-sm ${
              photoMessage.type === "error"
                ? "border-red-800/25 bg-red-950/5 text-red-900"
                : "border-forest/25 bg-forest/10 text-forest"
            }`}
          >
            {photoMessage.type === "error" ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{photoMessage.text}</span>
          </div>
        )}

        <form onSubmit={handlePhotoUpload} className="mt-5 space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center border border-dashed border-charcoal/25 bg-cream/70 px-6 py-8 text-center transition-colors hover:border-forest">
            <Upload className="h-6 w-6 text-forest" />
            <span className="mt-2 text-sm font-medium text-charcoal">
              {selectedFiles.length > 0
                ? `${selectedFiles.length} photo(s) ready to upload`
                : "Choose 1–5 JPEG/PNG storefront photographs"}
            </span>
            <span className="mt-1 font-mono text-[11px] text-stone">
              Max 5 MiB per file
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png"
              multiple
              onChange={(e) =>
                setSelectedFiles(Array.from(e.target.files ?? []))
              }
              className="sr-only"
            />
          </label>

          {/* Small thumbnail previews of selected files before upload */}
          {localPreviews.length > 0 && (
            <div className="space-y-2">
              <p className="font-mono text-[11px] tracking-[0.12em] text-stone uppercase">
                Selected Previews (Not Uploaded Yet)
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {localPreviews.map((item, idx) => (
                  <div
                    key={`${item.file.name}-${idx}`}
                    className="group relative border border-charcoal/15 bg-cream p-1.5"
                  >
                    <div className="relative aspect-square w-full overflow-hidden bg-sand">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.url}
                        alt={item.file.name}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removeSelectedFile(idx)}
                        aria-label={`Remove ${item.file.name}`}
                        className="absolute top-1 right-1 rounded-full bg-charcoal/80 p-1 text-cream transition-colors hover:bg-red-800"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                    <p className="mt-1 truncate font-mono text-[10px] text-charcoal">
                      {item.file.name}
                    </p>
                    <p className="font-mono text-[10px] text-stone">
                      {Math.round(item.file.size / 1024)} KB
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={uploadingPhotos || selectedFiles.length === 0}
            className="rounded-full bg-forest px-6 py-3 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-forest-dark disabled:opacity-50"
          >
            {uploadingPhotos ? "Uploading..." : "Upload Photos"}
          </button>
        </form>

        {/* Small thumbnail previews of uploaded photos */}
        {uploadedAssetIds.length > 0 && (
          <div className="mt-6 border-t border-charcoal/10 pt-5">
            <p className="font-mono text-xs tracking-[0.12em] text-forest uppercase">
              Uploaded Photos ({uploadedAssetIds.length})
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {uploadedAssetIds.map((id, idx) => (
                <div
                  key={id}
                  className="relative border border-forest/30 bg-cream p-1.5"
                >
                  <div className="relative aspect-square w-full overflow-hidden bg-sand">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={getShopPhotoProxyUrl(id)}
                      alt={`Uploaded shop photo ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setUploadedAssetIds((prev) =>
                          prev.filter((item) => item !== id)
                        )
                      }
                      aria-label="Remove uploaded photo"
                      className="absolute top-1 right-1 rounded-full bg-charcoal/80 p-1 text-cream transition-colors hover:bg-red-800"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="mt-1 flex items-center gap-1 font-mono text-[10px] text-forest">
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                    <span className="truncate">Uploaded #{idx + 1}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Step 2: Shop Details */}
      <div className="border border-charcoal/12 bg-beige/45 p-6 sm:p-8">
        <div className="flex items-center gap-2.5">
          <Store className="h-5 w-5 text-forest" />
          <h2 className="text-xl font-semibold text-charcoal">
            {resubmitRequestId
              ? "2. Update & Resubmit Shop Details"
              : "2. Enter Shop Details"}
          </h2>
        </div>

        {requestFeedback && (
          <div
            role={requestFeedback.type === "error" ? "alert" : "status"}
            className={`mt-4 flex items-start gap-2 border p-3.5 text-sm ${
              requestFeedback.type === "error"
                ? "border-red-800/25 bg-red-950/5 text-red-900"
                : "border-forest/25 bg-forest/10 text-forest"
            }`}
          >
            {requestFeedback.type === "error" ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{requestFeedback.text}</span>
          </div>
        )}

        <form onSubmit={handleSubmitRequest} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-mono text-xs tracking-[0.12em] text-charcoal uppercase">
                Shop Name
              </label>
              <input
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="e.g., Shree Ganesh Kirana"
                className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-xs tracking-[0.12em] text-charcoal uppercase">
                Business Contact Number
              </label>
              <input
                type="tel"
                required
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                placeholder="+91 98765 43210"
                className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block font-mono text-xs tracking-[0.12em] text-charcoal uppercase">
              Description
            </label>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe your store, specialties, and products..."
              className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-mono text-xs tracking-[0.12em] text-charcoal uppercase">
                Street
              </label>
              <input
                type="text"
                required
                value={address.street}
                onChange={(e) =>
                  setAddress((a) => ({ ...a, street: e.target.value }))
                }
                className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-xs tracking-[0.12em] text-charcoal uppercase">
                City
              </label>
              <input
                type="text"
                required
                value={address.city}
                onChange={(e) =>
                  setAddress((a) => ({ ...a, city: e.target.value }))
                }
                className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-xs tracking-[0.12em] text-charcoal uppercase">
                State
              </label>
              <input
                type="text"
                required
                value={address.state}
                onChange={(e) =>
                  setAddress((a) => ({ ...a, state: e.target.value }))
                }
                className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-xs tracking-[0.12em] text-charcoal uppercase">
                Postal Code
              </label>
              <input
                type="text"
                required
                value={address.postalCode}
                onChange={(e) =>
                  setAddress((a) => ({ ...a, postalCode: e.target.value }))
                }
                className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-xs tracking-[0.12em] text-charcoal uppercase">
                Country
              </label>
              <input
                type="text"
                required
                value={address.country}
                onChange={(e) =>
                  setAddress((a) => ({ ...a, country: e.target.value }))
                }
                className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submittingRequest}
            className="rounded-full bg-forest px-7 py-3.5 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-forest-dark disabled:opacity-50"
          >
            {submittingRequest
              ? "Submitting..."
              : resubmitRequestId
                ? "Resubmit Shop Request"
                : "Submit Shop Request"}
          </button>
        </form>
      </div>
    </div>
  );
}
