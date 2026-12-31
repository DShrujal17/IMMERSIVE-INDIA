import productsData from '@/data/products.json';
import { CartItem, Product } from '@/types/shop';

export const INVENTORY: Product[] = productsData as Product[];

export function getProductById(id: number): Product | undefined {
  return INVENTORY.find((item) => item.id === id);
}

export function formatInventoryForPrompt(): string {
  return INVENTORY.map((p) => {
    const status = p.available ? `In Stock (${p.stock} left)` : 'Out of Stock';
    const kw = p.keywords?.length ? ` | Terms: ${p.keywords.join(', ')}` : '';
    return `[ID:${p.id}] ${p.name} | Category: ${p.category} | Price: ₹${p.price} per ${p.unit} | ${status}${kw}`;
  }).join('\n');
}

export interface CartUpdateInstruction {
  productId: number;
  quantity: number;
  action: 'add' | 'set' | 'remove';
}

/**
 * Applies structured cart updates and recalculates all subtotals and total
 * programmatically from products.json so prices are always 100% accurate.
 */
export function applyCartUpdates(
  currentCart: Array<{ productId: number; quantity: number }>,
  updates: CartUpdateInstruction[] = []
): { cart: CartItem[]; total: number } {
  const qtyMap = new Map<number, number>();

  for (const item of currentCart) {
    if (item.quantity > 0) {
      qtyMap.set(item.productId, item.quantity);
    }
  }

  for (const upd of updates) {
    const product = getProductById(upd.productId);
    if (!product || !product.available) continue;

    const existing = qtyMap.get(upd.productId) ?? 0;
    let nextQty = existing;

    if (upd.action === 'add') {
      nextQty = existing + Math.max(0, Math.floor(upd.quantity));
    } else if (upd.action === 'set') {
      nextQty = Math.max(0, Math.floor(upd.quantity));
    } else if (upd.action === 'remove') {
      nextQty = Math.max(0, existing - Math.max(1, Math.floor(upd.quantity || existing)));
    }

    nextQty = Math.min(nextQty, product.stock);
    if (nextQty > 0) {
      qtyMap.set(upd.productId, nextQty);
    } else {
      qtyMap.delete(upd.productId);
    }
  }

  const cart: CartItem[] = [];
  let total = 0;

  for (const [productId, quantity] of qtyMap.entries()) {
    const product = getProductById(productId);
    if (!product) continue;
    const subtotal = product.price * quantity;
    total += subtotal;
    cart.push({
      productId: product.id,
      name: product.name,
      unit: product.unit,
      price: product.price,
      quantity,
      subtotal,
    });
  }

  return { cart, total };
}

export function formatCartForPrompt(cart: CartItem[], total: number): string {
  if (cart.length === 0) {
    return 'Current customer basket is empty (Total: ₹0).';
  }
  const lines = cart.map(
    (item) => `- ${item.quantity} x ${item.name} (${item.unit}) @ ₹${item.price} = ₹${item.subtotal}`
  );
  return `Current customer basket:\n${lines.join('\n')}\nProgrammatic Total: ₹${total}`;
}
