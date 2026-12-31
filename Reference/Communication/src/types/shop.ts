export type AnimationState =
  | 'idle'
  | 'greeting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'walking'
  | 'picking'
  | 'handover';

export type BagState = 'none' | 'in_hand' | 'on_table' | 'handed_over';

export interface FetchTask {
  productId: number;
  productName: string;
  walkTo: [number, number, number];
  lookAt: [number, number, number];
}

export interface Product {
  id: number;
  name: string;
  category: string;
  price: number;
  unit: string;
  stock: number;
  available: boolean;
  brand?: string;
  keywords?: string[];
  discount?: string;
}

export interface CartItem {
  productId: number;
  name: string;
  unit: string;
  price: number;
  quantity: number;
  subtotal: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface ChatApiRequest {
  sessionId: string;
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
  }>;
  cart?: Array<{
    productId: number;
    quantity: number;
  }>;
  preferDevanagariHindi?: boolean;
}

export interface ChatApiResponse {
  reply: string;
  cart: CartItem[];
  total: number;
  addedProductIds?: number[];
  paymentConfirmed?: boolean;
  error?: string;
}
