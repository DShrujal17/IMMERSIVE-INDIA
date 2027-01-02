"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Box,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  PackagePlus,
  Plus,
  RefreshCw,
  RotateCcw,
  Store,
  X,
  XCircle,
} from "lucide-react";
import type {
  ApiError,
  OwnerShop,
  OwnerShopListResponse,
  Product,
  ProductListResponse,
  ShopRequestItem,
  ShopRequestListResponse,
  ShopRequestStatus,
  ShopSceneResponse,
} from "@/lib/api/types";
import { getShopPhotoProxyUrl } from "@/lib/api/shops";
import { ShopGlbPreview } from "@/components/three/ShopGlbPreview";
import { PaginationControls } from "@/components/PaginationControls";

const ITEMS_PER_PAGE = 6;

type OwnerTab = "onboarding" | "shops";

export function OwnerDashboard() {
  const [activeTab, setActiveTab] = useState<OwnerTab>("onboarding");

  // Owner requests list
  const [requests, setRequests] = useState<ShopRequestItem[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [requestsPage, setRequestsPage] = useState(1);

  // Owner approved shops & products
  const [shops, setShops] = useState<OwnerShop[]>([]);
  const [loadingShops, setLoadingShops] = useState(true);
  const [shopsPage, setShopsPage] = useState(1);
  const [selectedShop, setSelectedShop] = useState<OwnerShop | null>(null);

  const [productsData, setProductsData] = useState<ProductListResponse | null>(
    null
  );
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productPage, setProductPage] = useState(1);
  const [ownerScene, setOwnerScene] = useState<ShopSceneResponse | null>(null);
  const [loadingOwnerScene, setLoadingOwnerScene] = useState(false);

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

  useEffect(() => {
    if (!selectedShop) {
      setOwnerScene(null);
      return;
    }
    let cancelled = false;
    setLoadingOwnerScene(true);
    fetch(`/api/shops/${encodeURIComponent(selectedShop.id)}/scenes`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? (res.json() as Promise<ShopSceneResponse>) : null))
      .then((data) => {
        if (!cancelled) setOwnerScene(data);
      })
      .catch(() => {
        if (!cancelled) setOwnerScene(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingOwnerScene(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedShop]);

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
          <CheckCircle2 className="h-3 w-3" /> Approved &amp; Assigned
        </span>
      );
    }
    if (status === "Accepted") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-olive/20 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.1em] text-forest uppercase">
          <Clock className="h-3 w-3" /> Accepted · 3D In Progress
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
        <div className="space-y-8">
          <div className="flex flex-col items-start justify-between gap-4 border border-charcoal/12 bg-beige/45 p-6 sm:flex-row sm:items-center sm:p-8">
            <div>
              <h2 className="text-xl font-semibold text-charcoal">
                Launch Your 3D Storefront
              </h2>
              <p className="mt-1 text-sm text-stone">
                Upload storefront photographs and submit your shop details for Admin 3D creation and approval.
              </p>
            </div>
            <Link
              href="/dashboard/add-shop"
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-forest px-6 py-3 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-forest-dark"
            >
              <Plus className="h-4 w-4" />
              <span>Add Your Shop</span>
            </Link>
          </div>

          <div className="space-y-4">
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
              <div className="border border-charcoal/12 bg-beige/35 p-10 text-center text-sm text-stone">
                You haven&apos;t submitted any shop requests yet. Click{" "}
                <strong className="text-charcoal">Add Your Shop</strong> above to get started.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  {requests
                    .slice(
                      (requestsPage - 1) * ITEMS_PER_PAGE,
                      requestsPage * ITEMS_PER_PAGE
                    )
                    .map((req) => (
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

                    {req.photoAssetIds.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {req.photoAssetIds.map((assetId, idx) => (
                          <div
                            key={assetId}
                            className="h-14 w-14 overflow-hidden border border-charcoal/15 bg-sand"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={getShopPhotoProxyUrl(assetId)}
                              alt={`${req.shopName} photo ${idx + 1}`}
                              className="h-full w-full object-cover"
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {req.status === "Rejected" && (
                      <div className="mt-4 space-y-3 border-t border-charcoal/10 pt-3">
                        {req.rejectionReason && (
                          <p className="text-xs text-red-900">
                            <strong>Admin Note:</strong> {req.rejectionReason}
                          </p>
                        )}
                        <Link
                          href={`/dashboard/add-shop?resubmit=${encodeURIComponent(req.id)}`}
                          className="inline-flex items-center gap-1.5 rounded-full border border-charcoal/20 px-4 py-2 font-mono text-[11px] font-semibold tracking-[0.12em] text-charcoal uppercase hover:border-forest hover:text-forest"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Edit &amp; Resubmit</span>
                        </Link>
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
                <PaginationControls
                  page={requestsPage}
                  totalPages={Math.max(1, Math.ceil(requests.length / ITEMS_PER_PAGE))}
                  totalItems={requests.length}
                  pageSize={ITEMS_PER_PAGE}
                  itemLabel="requests"
                  onPageChange={setRequestsPage}
                />
              </>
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
                {shops
                  .slice(
                    (shopsPage - 1) * ITEMS_PER_PAGE,
                    shopsPage * ITEMS_PER_PAGE
                  )
                  .map((shop) => {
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
              <PaginationControls
                page={shopsPage}
                totalPages={Math.max(1, Math.ceil(shops.length / ITEMS_PER_PAGE))}
                totalItems={shops.length}
                pageSize={ITEMS_PER_PAGE}
                itemLabel="shops"
                onPageChange={setShopsPage}
              />

              {selectedShop && (
                <div className="space-y-10 border-t border-charcoal/12 pt-10">
                  {/* 3D Shop Preview */}
                  <div className="border border-charcoal/12 bg-beige/45 p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="flex items-center gap-2 text-xl font-semibold text-charcoal">
                          <Box className="h-5 w-5 text-forest" />
                          3D Shop View — {selectedShop.name}
                        </h3>
                        <p className="mt-1 text-xs text-stone">
                          Drag to rotate and scroll to zoom inside your assigned 3D store.
                        </p>
                      </div>
                      {ownerScene && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-3 py-1 font-mono text-[11px] uppercase ${
                              ownerScene.isPublished
                                ? "bg-forest text-cream"
                                : "bg-sand text-charcoal"
                            }`}
                          >
                            {ownerScene.isPublished ? "3D Published" : "3D Draft"}
                          </span>
                          <Link
                            href={`/dashboard/manage-3d/${encodeURIComponent(selectedShop.id)}`}
                            className="inline-flex items-center gap-1.5 rounded-full bg-forest px-4 py-1.5 text-xs font-semibold tracking-[0.12em] text-cream uppercase transition-colors hover:bg-forest-dark"
                          >
                            <Box className="h-3.5 w-3.5" />
                            Manage 3D Shop
                          </Link>
                        </div>
                      )}
                    </div>

                    <div className="mt-4">
                      {loadingOwnerScene ? (
                        <div className="flex h-[340px] items-center justify-center border border-charcoal/12 bg-cream font-mono text-xs text-stone">
                          Loading 3D shop...
                        </div>
                      ) : ownerScene ? (
                        <div className="space-y-2">
                          <p className="font-mono text-[11px] text-stone">
                            Scene v{ownerScene.activeVersion} · Engine: {ownerScene.engine}
                          </p>
                          <ShopGlbPreview
                            modelUrl={getShopPhotoProxyUrl(ownerScene.modelAssetId)}
                          />
                        </div>
                      ) : (
                        <div className="border border-dashed border-charcoal/20 bg-cream p-6 text-center text-xs text-stone">
                          Your 3D shop model is not available yet.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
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
