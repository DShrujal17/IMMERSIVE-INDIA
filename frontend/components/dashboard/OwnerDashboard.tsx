"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  ImagePlus,
  PackagePlus,
  RefreshCw,
  RotateCcw,
  Store,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import type {
  ApiError,
  OwnerShop,
  OwnerShopListResponse,
  Product,
  ProductListResponse,
  ShopPhotoUploadResponse,
  ShopRequestItem,
  ShopRequestListResponse,
  ShopRequestStatus,
} from "@/lib/api/types";
import { getShopPhotoProxyUrl } from "@/lib/api/shops";

type OwnerTab = "onboarding" | "shops";

const EMPTY_ADDRESS = {
  street: "",
  city: "",
  state: "",
  postalCode: "",
  country: "India",
};

export function OwnerDashboard() {
  const [activeTab, setActiveTab] = useState<OwnerTab>("onboarding");

  // Photo upload state
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [uploadedAssetIds, setUploadedAssetIds] = useState<string[]>([]);
  const [photoMessage, setPhotoMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Shop request form state
  const [resubmitId, setResubmitId] = useState<string | null>(null);
  const [shopName, setShopName] = useState("");
  const [description, setDescription] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [address, setAddress] = useState(EMPTY_ADDRESS);
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [requestFeedback, setRequestFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Owner requests list
  const [requests, setRequests] = useState<ShopRequestItem[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(true);

  // Owner approved shops & products
  const [shops, setShops] = useState<OwnerShop[]>([]);
  const [loadingShops, setLoadingShops] = useState(true);
  const [selectedShop, setSelectedShop] = useState<OwnerShop | null>(null);

  const [productsData, setProductsData] = useState<ProductListResponse | null>(
    null
  );
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productPage, setProductPage] = useState(1);

  // Create product state
  const [prodName, setProdName] = useState("");
  const [prodBrand, setProdBrand] = useState("");
  const [prodCategory, setProdCategory] = useState("");
  const [prodPackageSize, setProdPackageSize] = useState("");
  const [prodDescription, setProdDescription] = useState("");
  const [prodPrice, setProdPrice] = useState("");
  const [prodAvailable, setProdAvailable] = useState(true);
  const [creatingProduct, setCreatingProduct] = useState(false);
  const [productFeedback, setProductFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Edit product modal state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editPrice, setEditPrice] = useState("");
  const [editAvailable, setEditAvailable] = useState(true);
  const [editDescription, setEditDescription] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const loadRequests = useCallback(async () => {
    setLoadingRequests(true);
    try {
      const res = await fetch("/api/owner/shop-requests", {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as ShopRequestListResponse;
        setRequests(data.items);
      }
    } finally {
      setLoadingRequests(false);
    }
  }, []);

  const loadShops = useCallback(async () => {
    setLoadingShops(true);
    try {
      const res = await fetch("/api/owner/shops", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as OwnerShopListResponse;
        setShops(data.items);
        if (data.items.length > 0) {
          setSelectedShop((prev) =>
            prev
              ? data.items.find((s) => s.id === prev.id) ?? data.items[0]
              : data.items[0]
          );
        } else {
          setSelectedShop(null);
        }
      }
    } finally {
      setLoadingShops(false);
    }
  }, []);

  const loadShopProducts = useCallback(async (shopId: string, page: number) => {
    setLoadingProducts(true);
    try {
      const res = await fetch(
        `/api/owner/shops/${encodeURIComponent(shopId)}/products?page=${page}&pageSize=20`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as ProductListResponse;
        setProductsData(data);
      }
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
    loadShops();
  }, [loadRequests, loadShops]);

  useEffect(() => {
    if (selectedShop) {
      loadShopProducts(selectedShop.id, productPage);
    } else {
      setProductsData(null);
    }
  }, [selectedShop, productPage, loadShopProducts]);

  async function handlePhotoUpload(e: React.FormEvent) {
    e.preventDefault();
    setPhotoMessage(null);
    if (selectedFiles.length < 1 || selectedFiles.length > 5) {
      setPhotoMessage({
        type: "error",
        text: "Select 1 to 5 JPEG or PNG files (max 5 MiB each).",
      });
      return;
    }

    const formData = new FormData();
    for (const file of selectedFiles) {
      formData.append("Files", file);
    }

    setUploadingPhotos(true);
    try {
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
          text: payload?.error?.message ?? "Photo upload failed.",
        });
        return;
      }

      const newIds = payload.assets.map((a) => a.assetId);
      setUploadedAssetIds((prev) => Array.from(new Set([...prev, ...newIds])));
      setSelectedFiles([]);
      setPhotoMessage({
        type: "success",
        text: `Uploaded ${newIds.length} ready photo(s) and attached to your request draft.`,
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
        text: "Upload at least one shop photo before submitting your request.",
      });
      return;
    }

    setSubmittingRequest(true);
    try {
      const endpoint = resubmitId
        ? `/api/owner/shop-requests/${encodeURIComponent(resubmitId)}/resubmit`
        : "/api/owner/shop-requests";
      const method = resubmitId ? "PUT" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopName: shopName.trim(),
          description: description.trim(),
          address: {
            street: address.street.trim(),
            city: address.city.trim(),
            state: address.state.trim(),
            postalCode: address.postalCode.trim(),
            country: address.country.trim(),
          },
          contactNumber: contactNumber.trim(),
          photoAssetIds: uploadedAssetIds,
        }),
      });

      const payload = (await res.json()) as ShopRequestItem & {
        error?: ApiError;
      };

      if (!res.ok) {
        setRequestFeedback({
          type: "error",
          text: payload?.error?.message ?? "Could not submit shop request.",
        });
        return;
      }

      setRequestFeedback({
        type: "success",
        text: resubmitId
          ? "Rejected request resubmitted for Admin review."
          : "Shop request submitted! Status: Pending Admin review.",
      });
      setResubmitId(null);
      setShopName("");
      setDescription("");
      setContactNumber("");
      setAddress(EMPTY_ADDRESS);
      setUploadedAssetIds([]);
      loadRequests();
    } finally {
      setSubmittingRequest(false);
    }
  }

  function startResubmit(req: ShopRequestItem) {
    setResubmitId(req.id);
    setShopName(req.shopName);
    setDescription(req.description);
    setContactNumber(req.contactNumber);
    setAddress(req.address);
    setUploadedAssetIds(req.photoAssetIds);
    setRequestFeedback(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedShop) return;
    setProductFeedback(null);
    setCreatingProduct(true);

    try {
      const res = await fetch(
        `/api/owner/shops/${encodeURIComponent(selectedShop.id)}/products`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: prodName.trim(),
            brand: prodBrand.trim(),
            category: prodCategory.trim(),
            packageSize: prodPackageSize.trim(),
            description: prodDescription.trim(),
            price: prodPrice.trim(),
            isAvailable: prodAvailable,
          }),
        }
      );

      const payload = (await res.json()) as Product & { error?: ApiError };
      if (!res.ok) {
        setProductFeedback({
          type: "error",
          text: payload?.error?.message ?? "Unable to create product.",
        });
        return;
      }

      setProdName("");
      setProdBrand("");
      setProdCategory("");
      setProdPackageSize("");
      setProdDescription("");
      setProdPrice("");
      setProdAvailable(true);
      setProductFeedback({
        type: "success",
        text: `Added "${payload.name}" to ${selectedShop.name}.`,
      });
      loadShopProducts(selectedShop.id, 1);
      setProductPage(1);
    } finally {
      setCreatingProduct(false);
    }
  }

  function openEditModal(product: Product) {
    setEditingProduct(product);
    setEditPrice(product.price);
    setEditAvailable(product.isAvailable);
    setEditDescription(product.description);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProduct || !selectedShop) return;

    const patchBody: Record<string, unknown> = {};
    if (editPrice.trim() !== editingProduct.price) {
      patchBody.price = editPrice.trim();
    }
    if (editAvailable !== editingProduct.isAvailable) {
      patchBody.isAvailable = editAvailable;
    }
    if (editDescription.trim() !== editingProduct.description) {
      patchBody.description = editDescription.trim();
    }

    if (Object.keys(patchBody).length === 0) {
      setEditingProduct(null);
      return;
    }

    setSavingEdit(true);
    try {
      const res = await fetch(
        `/api/owner/products/${encodeURIComponent(editingProduct.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patchBody),
        }
      );
      if (res.ok) {
        setEditingProduct(null);
        loadShopProducts(selectedShop.id, productPage);
      } else {
        const err = (await res.json()) as { error?: ApiError };
        setProductFeedback({
          type: "error",
          text: err?.error?.message ?? "Failed to update product.",
        });
      }
    } finally {
      setSavingEdit(false);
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

  const pendingCount = requests.filter((r) => r.status === "Pending").length;

  return (
    <div className="space-y-10">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          { label: "Shop Requests", value: String(requests.length) },
          { label: "Pending Review", value: String(pendingCount) },
          { label: "Approved Shops", value: String(shops.length) },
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

      <div className="flex flex-wrap items-center gap-3 border-b border-charcoal/12 pb-4">
        <button
          type="button"
          onClick={() => setActiveTab("onboarding")}
          className={`relative rounded-full px-5 py-2.5 font-mono text-xs tracking-[0.12em] uppercase transition-colors ${
            activeTab === "onboarding"
              ? "text-cream"
              : "border border-charcoal/15 text-stone hover:text-charcoal"
          }`}
        >
          {activeTab === "onboarding" && (
            <motion.span
              layoutId="owner-tab-pill"
              transition={{ type: "spring", stiffness: 360, damping: 30 }}
              className="absolute inset-0 rounded-full bg-forest"
            />
          )}
          <span className="relative z-10">
            Onboarding &amp; Requests ({requests.length})
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab("shops");
            loadShops();
          }}
          className={`relative rounded-full px-5 py-2.5 font-mono text-xs tracking-[0.12em] uppercase transition-colors ${
            activeTab === "shops"
              ? "text-cream"
              : "border border-charcoal/15 text-stone hover:text-charcoal"
          }`}
        >
          {activeTab === "shops" && (
            <motion.span
              layoutId="owner-tab-pill"
              transition={{ type: "spring", stiffness: 360, damping: 30 }}
              className="absolute inset-0 rounded-full bg-forest"
            />
          )}
          <span className="relative z-10">
            My Shops &amp; Products ({shops.length})
          </span>
        </button>
      </div>

      {activeTab === "onboarding" ? (
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="space-y-8 lg:col-span-7">
            {/* Step 1: Upload Storefront Photos */}
            <div className="border border-charcoal/12 bg-beige/45 p-6 sm:p-8">
              <div className="flex items-center gap-2.5">
                <ImagePlus className="h-5 w-5 text-forest" />
                <h2 className="text-xl font-semibold text-charcoal">
                  1. Upload Storefront Photos
                </h2>
              </div>
              <p className="mt-1.5 text-sm text-stone">
                Upload 1–5 JPEG or PNG photos (max 5 MiB each). Uploaded photos
                can be attached to your shop request below.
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
                      ? `${selectedFiles.length} file(s) selected`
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

                <button
                  type="submit"
                  disabled={uploadingPhotos || selectedFiles.length === 0}
                  className="rounded-full bg-forest px-6 py-3 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-forest-dark disabled:opacity-50"
                >
                  {uploadingPhotos ? "Uploading..." : "Upload Photos"}
                </button>
              </form>

              {uploadedAssetIds.length > 0 && (
                <div className="mt-6 border-t border-charcoal/10 pt-4">
                  <p className="font-mono text-xs tracking-[0.12em] text-charcoal uppercase">
                    Attached Photo Assets ({uploadedAssetIds.length})
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {uploadedAssetIds.map((assetId) => (
                      <div
                        key={assetId}
                        className="group relative aspect-[4/3] overflow-hidden border border-charcoal/12 bg-sand"
                      >
                        <Image
                          src={getShopPhotoProxyUrl(assetId)}
                          alt="Uploaded storefront photo"
                          fill
                          unoptimized
                          className="object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setUploadedAssetIds((ids) =>
                              ids.filter((id) => id !== assetId)
                            )
                          }
                          aria-label="Remove photo from request"
                          className="absolute top-1.5 right-1.5 rounded-full bg-charcoal/80 p-1 text-cream hover:bg-red-900"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Submit or Resubmit Shop Request */}
            <div className="border border-charcoal/12 bg-beige/45 p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-semibold text-charcoal">
                  {resubmitId
                    ? "2. Resubmit Rejected Request"
                    : "2. Submit Shop Request"}
                </h2>
                {resubmitId && (
                  <button
                    type="button"
                    onClick={() => {
                      setResubmitId(null);
                      setShopName("");
                      setDescription("");
                      setContactNumber("");
                      setAddress(EMPTY_ADDRESS);
                      setUploadedAssetIds([]);
                    }}
                    className="font-mono text-xs text-stone underline hover:text-charcoal"
                  >
                    Cancel Resubmit
                  </button>
                )}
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

              <form onSubmit={handleSubmitRequest} className="mt-6 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block font-mono text-xs tracking-wider text-charcoal uppercase">
                      Shop Name
                    </label>
                    <input
                      type="text"
                      required
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      placeholder="Example Grocery"
                      className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-xs tracking-wider text-charcoal uppercase">
                      Business Contact
                    </label>
                    <input
                      type="text"
                      required
                      value={contactNumber}
                      onChange={(e) => setContactNumber(e.target.value)}
                      placeholder="9876543210"
                      className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-mono text-xs tracking-wider text-charcoal uppercase">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Neighbourhood grocery & essentials..."
                    className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block font-mono text-xs tracking-wider text-charcoal uppercase">
                      Street Address
                    </label>
                    <input
                      type="text"
                      required
                      value={address.street}
                      onChange={(e) =>
                        setAddress((a) => ({ ...a, street: e.target.value }))
                      }
                      placeholder="12 Market Road"
                      className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-xs tracking-wider text-charcoal uppercase">
                      City
                    </label>
                    <input
                      type="text"
                      required
                      value={address.city}
                      onChange={(e) =>
                        setAddress((a) => ({ ...a, city: e.target.value }))
                      }
                      placeholder="Pune"
                      className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-xs tracking-wider text-charcoal uppercase">
                      State
                    </label>
                    <input
                      type="text"
                      required
                      value={address.state}
                      onChange={(e) =>
                        setAddress((a) => ({ ...a, state: e.target.value }))
                      }
                      placeholder="Maharashtra"
                      className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-xs tracking-wider text-charcoal uppercase">
                      Postal Code
                    </label>
                    <input
                      type="text"
                      required
                      value={address.postalCode}
                      onChange={(e) =>
                        setAddress((a) => ({
                          ...a,
                          postalCode: e.target.value,
                        }))
                      }
                      placeholder="411001"
                      className="mt-1.5 w-full border border-charcoal/15 bg-cream px-3.5 py-2.5 text-sm focus:border-forest focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-xs tracking-wider text-charcoal uppercase">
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
                    : resubmitId
                      ? "Resubmit Request"
                      : "Submit Shop Request"}
                </button>
              </form>
            </div>
          </div>

          {/* Right column: My Shop Requests */}
          <div className="space-y-4 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs tracking-[0.16em] text-olive uppercase">
                My Shop Requests
              </h2>
              <button
                type="button"
                onClick={loadRequests}
                className="inline-flex items-center gap-1 font-mono text-xs text-forest uppercase hover:underline"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </button>
            </div>

            {loadingRequests ? (
              <div className="h-32 animate-pulse border border-charcoal/10 bg-beige/40" />
            ) : requests.length === 0 ? (
              <div className="border border-charcoal/12 bg-beige/35 p-8 text-center text-sm text-stone">
                You haven&apos;t submitted any shop requests yet.
              </div>
            ) : (
              <div className="space-y-4">
                {requests.map((req) => (
                  <motion.div
                    key={req.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="border border-charcoal/12 bg-beige/45 p-5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-lg font-semibold text-charcoal">
                        {req.shopName}
                      </h3>
                      {renderStatusBadge(req.status)}
                    </div>
                    <p className="mt-2 text-sm text-stone">{req.description}</p>
                    <p className="mt-2 font-mono text-xs text-stone">
                      {req.address.city}, {req.address.state} ·{" "}
                      {req.photoAssetIds.length} photo(s)
                    </p>

                    {req.status === "Rejected" && (
                      <div className="mt-4 space-y-3 border-t border-charcoal/10 pt-3">
                        {req.rejectionReason && (
                          <p className="text-xs text-red-900">
                            <strong>Reason:</strong> {req.rejectionReason}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => startResubmit(req)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-charcoal/20 px-4 py-2 font-mono text-[11px] font-semibold tracking-[0.12em] text-charcoal uppercase hover:border-forest hover:text-forest"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Edit &amp; Resubmit</span>
                        </button>
                      </div>
                    )}

                    {req.status === "Approved" && req.approvedShopId && (
                      <div className="mt-4 border-t border-charcoal/10 pt-3">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab("shops");
                            loadShops();
                          }}
                          className="font-mono text-xs font-semibold text-forest uppercase hover:underline"
                        >
                          Manage Products in My Shops →
                        </button>
                      </div>
                    )}
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Tab 2: My Approved Shops & Products */
        <div className="space-y-10">
          {loadingShops ? (
            <div className="h-32 animate-pulse border border-charcoal/10 bg-beige/40" />
          ) : shops.length === 0 ? (
            <div className="border border-charcoal/12 bg-beige/40 p-12 text-center">
              <Store className="mx-auto h-7 w-7 text-stone opacity-70" />
              <p className="mt-4 text-lg font-medium text-charcoal">
                No approved shops yet
              </p>
              <p className="mt-1 text-sm text-stone">
                Submit a shop request in the Onboarding tab and wait for Admin
                approval before adding products.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {shops.map((shop) => {
                  const isSelected = selectedShop?.id === shop.id;
                  return (
                    <button
                      key={shop.id}
                      type="button"
                      onClick={() => {
                        setSelectedShop(shop);
                        setProductPage(1);
                      }}
                      className={`border p-6 text-left transition-all ${
                        isSelected
                          ? "border-forest bg-beige/80"
                          : "border-charcoal/12 bg-beige/35 hover:border-charcoal/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xl font-semibold text-charcoal">
                          {shop.name}
                        </h3>
                        <span
                          className={`rounded-full px-3 py-1 font-mono text-[10px] tracking-[0.12em] uppercase ${
                            shop.isActive
                              ? "bg-forest text-cream"
                              : "bg-charcoal/15 text-charcoal"
                          }`}
                        >
                          {shop.isActive ? "Active" : "Inactive (Read-Only)"}
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-stone">
                        {shop.description}
                      </p>
                      <p className="mt-3 font-mono text-xs text-stone">
                        {shop.address.city}, {shop.address.state} · Contact:{" "}
                        {shop.contactNumber}
                      </p>
                    </button>
                  );
                })}
              </div>

              {selectedShop && (
                <div className="grid grid-cols-1 gap-10 border-t border-charcoal/12 pt-10 lg:grid-cols-12">
                  {/* Add Product Form */}
                  <div className="lg:col-span-5">
                    <div className="border border-charcoal/12 bg-beige/45 p-6">
                      <div className="flex items-center gap-2">
                        <PackagePlus className="h-5 w-5 text-forest" />
                        <h3 className="text-xl font-semibold text-charcoal">
                          Add Product
                        </h3>
                      </div>

                      {!selectedShop.isActive ? (
                        <p className="mt-4 text-sm text-stone">
                          This shop is currently inactive. Inactive shops are
                          read-only and cannot add or modify products.
                        </p>
                      ) : (
                        <>
                          {productFeedback && (
                            <div
                              role={
                                productFeedback.type === "error"
                                  ? "alert"
                                  : "status"
                              }
                              className={`mt-4 border p-3 text-sm ${
                                productFeedback.type === "error"
                                  ? "border-red-800/25 bg-red-950/5 text-red-900"
                                  : "border-forest/25 bg-forest/10 text-forest"
                              }`}
                            >
                              {productFeedback.text}
                            </div>
                          )}

                          <form
                            onSubmit={handleCreateProduct}
                            className="mt-5 space-y-4"
                          >
                            <div>
                              <label className="block font-mono text-xs uppercase">
                                Product Name
                              </label>
                              <input
                                type="text"
                                required
                                maxLength={200}
                                value={prodName}
                                onChange={(e) => setProdName(e.target.value)}
                                placeholder="Basmati Rice"
                                className="mt-1 w-full border border-charcoal/15 bg-cream px-3 py-2 text-sm focus:border-forest focus:outline-none"
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="block font-mono text-xs uppercase">
                                  Brand
                                </label>
                                <input
                                  type="text"
                                  required
                                  maxLength={150}
                                  value={prodBrand}
                                  onChange={(e) => setProdBrand(e.target.value)}
                                  placeholder="India Gate"
                                  className="mt-1 w-full border border-charcoal/15 bg-cream px-3 py-2 text-sm focus:border-forest focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="block font-mono text-xs uppercase">
                                  Category
                                </label>
                                <input
                                  type="text"
                                  required
                                  maxLength={100}
                                  value={prodCategory}
                                  onChange={(e) =>
                                    setProdCategory(e.target.value)
                                  }
                                  placeholder="grains"
                                  className="mt-1 w-full border border-charcoal/15 bg-cream px-3 py-2 text-sm focus:border-forest focus:outline-none"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="block font-mono text-xs uppercase">
                                  Package Size
                                </label>
                                <input
                                  type="text"
                                  required
                                  maxLength={100}
                                  value={prodPackageSize}
                                  onChange={(e) =>
                                    setProdPackageSize(e.target.value)
                                  }
                                  placeholder="1 kg"
                                  className="mt-1 w-full border border-charcoal/15 bg-cream px-3 py-2 text-sm focus:border-forest focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="block font-mono text-xs uppercase">
                                  Price (INR)
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={prodPrice}
                                  onChange={(e) => setProdPrice(e.target.value)}
                                  placeholder="120.00"
                                  className="mt-1 w-full border border-charcoal/15 bg-cream px-3 py-2 font-mono text-sm focus:border-forest focus:outline-none"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="block font-mono text-xs uppercase">
                                Description
                              </label>
                              <textarea
                                rows={3}
                                required
                                maxLength={2000}
                                value={prodDescription}
                                onChange={(e) =>
                                  setProdDescription(e.target.value)
                                }
                                placeholder="Aged long-grain basmati rice..."
                                className="mt-1 w-full border border-charcoal/15 bg-cream px-3 py-2 text-sm focus:border-forest focus:outline-none"
                              />
                            </div>
                            <label className="flex items-center gap-2.5 text-sm">
                              <input
                                type="checkbox"
                                checked={prodAvailable}
                                onChange={(e) =>
                                  setProdAvailable(e.target.checked)
                                }
                                className="h-4 w-4 accent-forest"
                              />
                              <span>Available in store</span>
                            </label>
                            <button
                              type="submit"
                              disabled={creatingProduct}
                              className="w-full rounded-full bg-forest px-6 py-3 text-xs font-semibold tracking-[0.14em] text-cream uppercase hover:bg-forest-dark disabled:opacity-50"
                            >
                              {creatingProduct
                                ? "Adding Product..."
                                : "Create Product"}
                            </button>
                          </form>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Owned Shop Products List */}
                  <div className="space-y-4 lg:col-span-7">
                    <h3 className="font-mono text-xs tracking-[0.16em] text-olive uppercase">
                      Catalogue Items ({productsData?.totalCount ?? 0})
                    </h3>

                    {loadingProducts ? (
                      <div className="h-40 animate-pulse border border-charcoal/10 bg-beige/40" />
                    ) : !productsData || productsData.items.length === 0 ? (
                      <div className="border border-charcoal/12 bg-beige/35 p-8 text-center text-sm text-stone">
                        No products added to this shop yet.
                      </div>
                    ) : (
                      <>
                        <div className="space-y-3">
                          {productsData.items.map((prod) => (
                            <div
                              key={prod.id}
                              className="flex flex-wrap items-center justify-between gap-4 border border-charcoal/12 bg-beige/40 p-5"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[11px] text-olive uppercase">
                                    {prod.category}
                                  </span>
                                  <span
                                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] uppercase ${
                                      prod.isAvailable
                                        ? "bg-forest/15 text-forest"
                                        : "bg-charcoal/10 text-stone"
                                    }`}
                                  >
                                    {prod.isAvailable
                                      ? "Available"
                                      : "Unavailable"}
                                  </span>
                                </div>
                                <h4 className="mt-1 text-lg font-semibold text-charcoal">
                                  {prod.name}
                                </h4>
                                <p className="font-mono text-xs text-stone">
                                  {prod.brand} · {prod.packageSize} · ₹
                                  {prod.price}
                                </p>
                              </div>

                              {selectedShop.isActive && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(prod)}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-charcoal/20 px-4 py-2 font-mono text-[11px] font-semibold uppercase hover:border-forest hover:text-forest"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  <span>Edit</span>
                                </button>
                              )}
                            </div>
                          ))}
                        </div>

                        {productsData.totalPages > 1 && (
                          <div className="flex items-center justify-between pt-2">
                            <span className="font-mono text-xs text-stone">
                              Page {productsData.page} /{" "}
                              {productsData.totalPages}
                            </span>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={productPage <= 1}
                                onClick={() =>
                                  setProductPage((p) => Math.max(1, p - 1))
                                }
                                className="rounded-full border border-charcoal/20 p-2 disabled:opacity-40"
                              >
                                <ChevronLeft className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                disabled={
                                  productPage >= productsData.totalPages
                                }
                                onClick={() => setProductPage((p) => p + 1)}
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
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Edit Product Modal */}
      <AnimatePresence>
        {editingProduct && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/60 p-4 backdrop-blur-sm"
            onClick={() => setEditingProduct(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.98 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md border border-charcoal/15 bg-cream p-7 text-charcoal shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-semibold">
                  Update {editingProduct.name}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="p-1 text-stone hover:text-charcoal"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form onSubmit={handleSaveEdit} className="mt-5 space-y-4">
                <div>
                  <label className="block font-mono text-xs uppercase">
                    Price (INR)
                  </label>
                  <input
                    type="text"
                    required
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="mt-1 w-full border border-charcoal/15 bg-beige/40 px-3 py-2 font-mono text-sm focus:border-forest focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-xs uppercase">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="mt-1 w-full border border-charcoal/15 bg-beige/40 px-3 py-2 text-sm focus:border-forest focus:outline-none"
                  />
                </div>
                <label className="flex items-center gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={editAvailable}
                    onChange={(e) => setEditAvailable(e.target.checked)}
                    className="h-4 w-4 accent-forest"
                  />
                  <span>Available in store</span>
                </label>
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingProduct(null)}
                    className="rounded-full border border-charcoal/20 px-5 py-2.5 text-xs font-semibold uppercase"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="rounded-full bg-forest px-6 py-2.5 text-xs font-semibold text-cream uppercase hover:bg-forest-dark disabled:opacity-50"
                  >
                    {savingEdit ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
