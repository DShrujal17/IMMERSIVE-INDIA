import { getProductById } from '@/lib/inventory';
import { FetchTask } from '@/types/shop';

export const DESK_POSITION: [number, number, number] = [2.55, 0, 1.05];
export const DESK_ROTATION_Y = -0.45;
// Clear waypoint around the left side of the reception desk into the main aisle
export const AISLE_ENTRY_WAYPOINT: [number, number, number] = [1.85, 0, 0.15];

/**
 * Maps any product from products.json to its real 3D shelf or refrigerator
 * location inside KariyanaStoreScene.
 */
export function getProductFetchTask(productId: number): FetchTask {
  const product = getProductById(productId);
  const name = product?.name ?? 'Grocery Item';
  const category = (product?.category ?? '').toLowerCase();

  // Dairy products -> Right-wall illuminated refrigerator
  if (category.includes('dairy')) {
    return {
      productId,
      productName: name,
      walkTo: [3.3, 0, -2.1],
      lookAt: [4.35, 1.35, -2.1],
    };
  }

  // Atta, flour, rice & grains -> Center Gondola 1 (back half)
  if (category.includes('atta') || category.includes('rice')) {
    return {
      productId,
      productName: name,
      walkTo: [-0.2, 0, -1.85],
      lookAt: [-1.25, 1.15, -1.85],
    };
  }

  // Dal, cooking oils, spices, tea & coffee -> Center Gondola 2
  if (
    category.includes('dal') ||
    category.includes('oil') ||
    category.includes('spice') ||
    category.includes('tea')
  ) {
    return {
      productId,
      productName: name,
      walkTo: [1.85, 0, -2.4],
      lookAt: [0.85, 1.15, -2.4],
    };
  }

  // Biscuits, snacks, personal care, household -> Center Gondola 1 (front half)
  return {
    productId,
    productName: name,
    walkTo: [-0.2, 0, -0.65],
    lookAt: [-1.25, 1.15, -0.65],
  };
}
