"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Box,
  CheckCircle2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type {
  ApiError,
  HotspotItemResponse,
  SceneHotspotsResponse,
  ShopSceneResponse,
} from "@/lib/api/types";
import { getShopPhotoProxyUrl } from "@/lib/api/shops";
import type { ShelfPlaceholder } from "./Manage3dShopCanvas";

const Manage3dShopCanvas = dynamic(() => import("./Manage3dShopCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-sand/40 font-mono text-xs text-stone">
      Loading 3D Manage Shop Editor...
    </div>
  ),
});

interface ModalTarget {
  mode: "create" | "edit";
  slotId: string;
  shelfId: string;
  slotKind: "default_product" | "empty_slot" | string;
  meshPrefix?: string | null;
  defaultTitle?: string | null;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  pickupPosition: [number, number, number];
  hotspot?: HotspotItemResponse;
}

export function Manage3dShopEditor({ shopId }: { shopId: string }) {
  const [scene, setScene] = useState<ShopSceneResponse | null>(null);
  const [hotspots, setHotspots] = useState<HotspotItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [addingEmptySlot, setAddingEmptySlot] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [modalTarget, setModalTarget] = useState<ModalTarget | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Form fields
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("groceries");
  const [packageSize, setPackageSize] = useState("1 pack");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [availableQuantity, setAvailableQuantity] = useState("10");
  const [discountPercent, setDiscountPercent] = useState("0");
  const [offerLabel, setOfferLabel] = useState("");
  const [isAvailable, setIsAvailable] = useState(true);

  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [sideFile, setSideFile] = useState<File | null>(null);

  const frontPreview = useMemo(
    () => (frontFile ? URL.createObjectURL(frontFile) : null),
    [frontFile]
  );
  const backPreview = useMemo(
    () => (backFile ? URL.createObjectURL(backFile) : null),
    [backFile]
  );
  const sidePreview = useMemo(
    () => (sideFile ? URL.createObjectURL(sideFile) : null),
    [sideFile]
  );

  useEffect(() => {
    return () => {
      if (frontPreview) URL.revokeObjectURL(frontPreview);
      if (backPreview) URL.revokeObjectURL(backPreview);
      if (sidePreview) URL.revokeObjectURL(sidePreview);
    };
  }, [frontPreview, backPreview, sidePreview]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sceneRes = await fetch(
        `/api/shops/${encodeURIComponent(shopId)}/scenes`,
        { cache: "no-store" }
      );
      if (!sceneRes.ok) {
        setError("3D shop model has not been assigned yet.");
        return;
      }
      const scenePayload = (await sceneRes.json()) as ShopSceneResponse;
      setScene(scenePayload);

      const hsRes = await fetch(
        `/api/scenes/${encodeURIComponent(scenePayload.sceneId)}/hotspots?version=${scenePayload.activeVersion}`,
        { cache: "no-store" }
      );
      if (hsRes.ok) {
        const hsPayload = (await hsRes.json()) as SceneHotspotsResponse;
        setHotspots(hsPayload.items);
      }
    } catch {
      setError("Unable to load 3D shop data.");
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const placeholders: ShelfPlaceholder[] = useMemo(() => {
    const raw = scene?.metadata?.placeholders;
    if (!Array.isArray(raw)) return [];
    return raw.map((item, idx) => {
      const obj = item as Record<string, unknown>;
      return {
        slotId: String(obj.slotId ?? `slot-${idx + 1}`),
        shelfId: String(obj.shelfId ?? "Shelf"),
        kind: String(obj.kind ?? "empty_slot"),
        meshPrefix: obj.meshPrefix ? String(obj.meshPrefix) : null,
        defaultTitle: obj.defaultTitle ? String(obj.defaultTitle) : null,
        position: (obj.position as [number, number, number]) ?? [0, 1.35, -3.2],
        rotation: (obj.rotation as [number, number, number]) ?? [0, 0, 0],
        scale: (obj.scale as [number, number, number]) ?? [0.35, 0.4, 0.3],
        pickupPosition: (obj.pickupPosition as [number, number, number]) ?? [0, 0, -2.3],
      };
    });
  }, [scene]);

  function openCreateModal(slot: ShelfPlaceholder) {
    setAddingEmptySlot(false);
    setModalTarget({
      mode: "create",
      slotId: slot.slotId,
      shelfId: slot.shelfId,
      slotKind: slot.kind ?? "empty_slot",
      meshPrefix: slot.meshPrefix,
      defaultTitle: slot.defaultTitle,
      position: slot.position,
      rotation: slot.rotation,
      scale: slot.scale,
      pickupPosition: slot.pickupPosition,
    });
    setName(slot.defaultTitle ?? "");
    setBrand("");
    setCategory("groceries");
    setPackageSize("1 pack");
    setDescription("");
    setPrice("");
    setAvailableQuantity("10");
    setDiscountPercent("0");
    setOfferLabel("");
    setIsAvailable(true);
    setFrontFile(null);
    setBackFile(null);
    setSideFile(null);
    setConfirmDelete(false);
    setFeedback(null);
  }

  function openEditModal(hotspot: HotspotItemResponse) {
    setAddingEmptySlot(false);
    const p = hotspot.product;
    setModalTarget({
      mode: "edit",
      slotId: hotspot.slotId,
      shelfId: hotspot.shelfId,
      slotKind: hotspot.slotKind ?? "empty_slot",
      meshPrefix: hotspot.meshPrefix,
      position: hotspot.position,
      rotation: hotspot.rotation,
      scale: hotspot.scale,
      pickupPosition: hotspot.pickupPosition,
      hotspot,
    });
    setName(p?.name ?? "");
    setBrand(p?.brand ?? "");
    setCategory(p?.category ?? "groceries");
    setPackageSize(p?.packageSize ?? "1 pack");
    setDescription(p?.description ?? "");
    setPrice(p?.price ?? "");
    setAvailableQuantity(String(p?.availableQuantity ?? 10));
    setDiscountPercent(String(p?.discountPercent ?? 0));
    setOfferLabel(p?.offerLabel ?? "");
    setIsAvailable(p?.isAvailable ?? true);
    setFrontFile(null);
    setBackFile(null);
    setSideFile(null);
    setConfirmDelete(false);
    setFeedback(null);
  }

  function handleEmptyShelfClick(
    point: [number, number, number],
    objectName: string
  ) {
    // Only allow adding slots on shelf surfaces, and block if occupied nearby
    const isOccupiedNearby = hotspots.some((h) => {
      const dx = h.position[0] - point[0];
      const dy = h.position[1] - point[1];
      const dz = h.position[2] - point[2];
      return Math.sqrt(dx * dx + dy * dy + dz * dz) < 0.55;
    });

    if (isOccupiedNearby) {
      setFeedback({
        type: "error",
        text: "This shelf spot is already occupied. Double-click the existing product or delete it first.",
      });
      return;
    }

    const customSlotId = `custom-${Date.now()}`;
    openCreateModal({
      slotId: customSlotId,
      shelfId: objectName,
      position: [point[0], point[1] + 0.02, point[2]],
      rotation: [0, 0, 0],
      scale: [0.35, 0.4, 0.3],
      pickupPosition: [point[0], 0, point[2] + 0.85],
    });
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!scene || !modalTarget) return;

    if (modalTarget.mode === "create" && modalTarget.slotKind !== "default_product" && !frontFile) {
      setFeedback({
        type: "error",
        text: "Please upload at least the Front product image to generate the 3D product model.",
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      if (modalTarget.hotspot?.productId) {
        fd.append("ProductId", modalTarget.hotspot.productId);
      }
      fd.append("Name", name.trim());
      fd.append("Brand", brand.trim() || "Store Brand");
      fd.append("Category", category.trim());
      fd.append("PackageSize", packageSize.trim());
      fd.append("Description", description.trim());
      fd.append("Price", price.trim());
      fd.append("AvailableQuantity", availableQuantity || "0");
      fd.append("DiscountPercent", discountPercent || "0");
      fd.append("OfferLabel", offerLabel.trim());
      fd.append("IsAvailable", String(isAvailable));

      fd.append("SceneId", scene.sceneId);
      fd.append("SceneVersion", String(scene.activeVersion));
      fd.append("SlotId", modalTarget.slotId);
      fd.append("ShelfId", modalTarget.shelfId);
      fd.append("SlotKind", modalTarget.slotKind);
      if (modalTarget.meshPrefix) fd.append("MeshPrefix", modalTarget.meshPrefix);
      fd.append("PositionJson", JSON.stringify(modalTarget.position));
      fd.append("RotationJson", JSON.stringify(modalTarget.rotation));
      fd.append("ScaleJson", JSON.stringify(modalTarget.scale));
      fd.append("PickupPositionJson", JSON.stringify(modalTarget.pickupPosition));

      if (frontFile) fd.append("FrontImage", frontFile);
      if (backFile) fd.append("BackImage", backFile);
      if (sideFile) fd.append("SideImage", sideFile);

      const res = await fetch(
        `/api/owner/shops/${encodeURIComponent(shopId)}/products-3d`,
        { method: "POST", body: fd }
      );
      const payload = (await res.json()) as HotspotItemResponse & {
        error?: ApiError;
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to save 3D product.",
        });
        return;
      }

      setModalTarget(null);
      setFeedback({
        type: "success",
        text: `Saved "${payload.product?.name ?? name}" with 3D model on ${payload.slotId}.`,
      });
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteProduct() {
    if (!modalTarget?.hotspot?.productId) return;
    setDeleting(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/owner/products/${encodeURIComponent(modalTarget.hotspot.productId)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { error?: ApiError };
        setFeedback({
          type: "error",
          text: err?.error?.message ?? "Failed to delete product.",
        });
        return;
      }
      setModalTarget(null);
      setFeedback({
        type: "success",
        text: "Product deleted and shelf slot is now empty.",
      });
      await loadData();
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="h-[520px] animate-pulse border border-charcoal/12 bg-beige/40" />
    );
  }

  if (error || !scene) {
    return (
      <div className="space-y-4 border border-charcoal/12 bg-beige/45 p-8 text-center">
        <p className="text-sm text-stone">{error ?? "3D shop not found."}</p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-full bg-forest px-5 py-2.5 text-xs font-semibold text-cream uppercase"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 font-mono text-xs tracking-[0.12em] text-forest uppercase hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </Link>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setAddingEmptySlot((prev) => !prev)}
            className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold tracking-[0.12em] uppercase transition-colors ${
              addingEmptySlot
                ? "bg-charcoal text-cream"
                : "border border-forest bg-cream text-forest hover:bg-forest hover:text-cream"
            }`}
          >
            <Plus className="h-4 w-4" />
            {addingEmptySlot ? "Click an Empty Shelf..." : "Add Slot on Empty Shelf"}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 border p-3.5 text-sm ${
            feedback.type === "error"
              ? "border-red-800/25 bg-red-950/5 text-red-900"
              : "border-forest/25 bg-forest/10 text-forest"
          }`}
        >
          {feedback.type === "error" ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-9">
          <div className="h-[560px] w-full overflow-hidden border border-charcoal/15 bg-cream">
            <Manage3dShopCanvas
              shopModelUrl={getShopPhotoProxyUrl(scene.modelAssetId)}
              placeholders={placeholders}
              hotspots={hotspots}
              addingEmptySlot={addingEmptySlot}
              onSelectPlaceholder={openCreateModal}
              onSelectHotspot={openEditModal}
              onEmptyShelfClick={handleEmptyShelfClick}
            />
          </div>
          <p className="mt-2 font-mono text-[11px] text-stone">
            Tip: Double-click any green <strong>(+)</strong> placeholder or existing product to add, edit, or delete it.
          </p>
        </div>

        <div className="space-y-4 lg:col-span-3">
          <div className="border border-charcoal/12 bg-beige/45 p-5">
            <h3 className="flex items-center gap-2 font-semibold text-charcoal">
              <Box className="h-4 w-4 text-forest" />
              Shelf Inventory ({hotspots.length})
            </h3>
            <p className="mt-1 text-xs text-stone">
              Scene v{scene.activeVersion} · {placeholders.length} preset slots
            </p>

            {hotspots.length === 0 ? (
              <p className="mt-4 text-xs text-stone">
                No products placed on shelves yet. Double-click a (+) marker in the 3D shop.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {hotspots.map((hs) => (
                  <button
                    key={hs.id}
                    type="button"
                    onClick={() => openEditModal(hs)}
                    className="w-full border border-charcoal/12 bg-cream p-3 text-left transition-colors hover:border-forest"
                  >
                    <p className="text-sm font-semibold text-charcoal">
                      {hs.product?.name ?? "Product"}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-stone">
                      ₹{hs.product?.price ?? "0.00"} · Qty:{" "}
                      {hs.product?.availableQuantity ?? 0}
                    </p>
                    {hs.product?.offerLabel && (
                      <span className="mt-1 inline-block rounded-full bg-forest/10 px-2 py-0.5 font-mono text-[10px] text-forest">
                        {hs.product.offerLabel}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit 3D Product Modal */}
      {modalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border border-charcoal/20 bg-cream p-6 sm:p-8">
            <div className="flex items-center justify-between border-b border-charcoal/12 pb-4">
              <div>
                <h3 className="text-xl font-semibold text-charcoal">
                  {modalTarget.mode === "edit"
                    ? "Edit 3D Shelf Product"
                    : "Add Product to Shelf"}
                </h3>
                <p className="font-mono text-[11px] text-stone">
                  Slot: {modalTarget.slotId} · Shelf: {modalTarget.shelfId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalTarget(null)}
                className="rounded-full p-1.5 text-stone hover:bg-sand hover:text-charcoal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block font-mono text-xs uppercase">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Tata Salt 1kg"
                    className="mt-1 w-full border border-charcoal/15 bg-beige/40 px-3 py-2 text-sm focus:border-forest focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-xs uppercase">
                    Price (INR) *
                  </label>
                  <input
                    type="text"
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="28.00"
                    className="mt-1 w-full border border-charcoal/15 bg-beige/40 px-3 py-2 font-mono text-sm focus:border-forest focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-xs uppercase">
                    Available Quantity *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={availableQuantity}
                    onChange={(e) => setAvailableQuantity(e.target.value)}
                    className="mt-1 w-full border border-charcoal/15 bg-beige/40 px-3 py-2 font-mono text-sm focus:border-forest focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-xs uppercase">
                    Discount (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={discountPercent}
                    onChange={(e) => setDiscountPercent(e.target.value)}
                    className="mt-1 w-full border border-charcoal/15 bg-beige/40 px-3 py-2 font-mono text-sm focus:border-forest focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-xs uppercase">
                    Offer / Combo Label
                  </label>
                  <input
                    type="text"
                    value={offerLabel}
                    onChange={(e) => setOfferLabel(e.target.value)}
                    placeholder="e.g., 10% OFF or Buy 2 Get 1"
                    className="mt-1 w-full border border-charcoal/15 bg-beige/40 px-3 py-2 text-sm focus:border-forest focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-xs uppercase">
                    Brand / Category
                  </label>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={brand}
                      onChange={(e) => setBrand(e.target.value)}
                      placeholder="Brand"
                      className="w-full border border-charcoal/15 bg-beige/40 px-3 py-2 text-sm focus:border-forest focus:outline-none"
                    />
                    <input
                      type="text"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder="Category"
                      className="w-full border border-charcoal/15 bg-beige/40 px-3 py-2 text-sm focus:border-forest focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-mono text-xs uppercase">
                  Description *
                </label>
                <textarea
                  rows={2}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Product details..."
                  className="mt-1 w-full border border-charcoal/15 bg-beige/40 px-3 py-2 text-sm focus:border-forest focus:outline-none"
                />
              </div>

              {/* Front, Back, Side Product Images */}
              <div className="space-y-2 border-t border-charcoal/10 pt-4">
                <p className="font-mono text-xs tracking-[0.12em] text-charcoal uppercase">
                  Product Images (Generates / Replaces 3D Pack Model)
                </p>
                {modalTarget.slotKind === "default_product" && (
                  <p className="text-xs text-stone">
                    This shelf slot already has a default 3D product. Leave images empty to keep it, or upload Front/Back/Side images to replace it with a new 3D model.
                  </p>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {[
                    {
                      label:
                        modalTarget.mode === "create" && modalTarget.slotKind !== "default_product"
                          ? "Front Image *"
                          : "Front Image (Optional)",
                      preview: frontPreview,
                      onChange: (f: File | null) => setFrontFile(f),
                    },
                    {
                      label: "Back Image",
                      preview: backPreview,
                      onChange: (f: File | null) => setBackFile(f),
                    },
                    {
                      label: "Side Image",
                      preview: sidePreview,
                      onChange: (f: File | null) => setSideFile(f),
                    },
                  ].map((imgField) => (
                    <label
                      key={imgField.label}
                      className="flex cursor-pointer flex-col items-center justify-center border border-dashed border-charcoal/25 bg-beige/30 p-3 text-center hover:border-forest"
                    >
                      {imgField.preview ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={imgField.preview}
                          alt={imgField.label}
                          className="mb-2 h-16 w-16 object-cover"
                        />
                      ) : null}
                      <span className="font-mono text-[11px] font-medium text-charcoal">
                        {imgField.label}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png"
                        onChange={(e) =>
                          imgField.onChange(e.target.files?.[0] ?? null)
                        }
                        className="sr-only"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-charcoal/12 pt-4">
                {modalTarget.mode === "edit" && modalTarget.hotspot ? (
                  confirmDelete ? (
                    <div className="flex flex-wrap items-center gap-2 border border-red-800/30 bg-red-950/5 px-3 py-2">
                      <span className="text-xs font-medium text-red-900">
                        Delete this product?
                      </span>
                      <button
                        type="button"
                        onClick={handleDeleteProduct}
                        disabled={deleting || saving}
                        className="rounded-full bg-red-900 px-3.5 py-1.5 text-[11px] font-semibold text-cream uppercase hover:bg-red-800 disabled:opacity-50"
                      >
                        {deleting ? "Deleting..." : "Confirm Delete"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        disabled={deleting}
                        className="rounded-full border border-charcoal/20 px-3 py-1.5 text-[11px] font-semibold text-charcoal uppercase"
                      >
                        Keep
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      disabled={deleting || saving}
                      className="inline-flex items-center gap-1.5 rounded-full border border-red-800/40 px-4 py-2.5 text-xs font-semibold text-red-900 uppercase hover:bg-red-900 hover:text-cream disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Product
                    </button>
                  )
                ) : (
                  <span />
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setModalTarget(null)}
                    className="rounded-full border border-charcoal/20 px-5 py-2.5 text-xs font-semibold text-charcoal uppercase"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || deleting}
                    className="rounded-full bg-forest px-6 py-2.5 text-xs font-semibold tracking-[0.12em] text-cream uppercase hover:bg-forest-dark disabled:opacity-50"
                  >
                    {saving ? "Generating 3D..." : "Save & Generate 3D"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
