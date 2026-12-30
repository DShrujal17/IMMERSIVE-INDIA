/**
 * Immersive India — Multi-Product Context-Aware AI Shopkeeper NLU & Planner
 *
 * Parses single OR multi-product natural language requests in ONE message:
 *   "I want two packets of Parle-G, one bottle of Fortune oil and a packet of Maggi."
 *
 * Features:
 *   - Per-clause quantity, brand, category, and size/variant resolution
 *   - Optimal single-trip aisle ordering (right -> center -> cooler -> left)
 *   - Honest stock validation & reservation (no overselling / no silent substitution)
 *   - Multi-turn context (variant clarification, partial stock confirmation)
 *   - Mid-trip "also bring me..." append support
 */

const NUMBER_WORDS = {
  a: 1, an: 1, one: 1, single: 1,
  two: 2, couple: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

const AISLE_ORDER = { right: 0, center: 1, cooler: 2, left: 3 };

function parseQuantity(text) {
  const numMatch = text.match(/\b(\d{1,2})\b/);
  if (numMatch) return Math.max(1, parseInt(numMatch[1], 10));
  for (const [word, val] of Object.entries(NUMBER_WORDS)) {
    const re = new RegExp(`\\b${word}\\b`, "i");
    if (re.test(text)) return val;
  }
  return 1;
}

function detectSizePreference(text) {
  const t = text.toLowerCase();
  if (/\b(big|large|family|10\s*kg|800\s*g|jumbo|bada|bigger)\b/.test(t)) return "big";
  if (/\b(small|mini|regular|5\s*kg|80\s*g|chota|smaller)\b/.test(t)) return "small";
  return null;
}

function isQuestionOnly(text) {
  const t = text.toLowerCase().trim();
  return /^(do you have|have you got|show me|what|which|list|is .* available|are .* available|any )\b/.test(t)
    && !/\b(bring|give|get|fetch|pick|grab|want|need|also)\b/.test(t);
}

function isAffirmative(text) {
  return /^(yes|yeah|yep|sure|ok|okay|please|go ahead|bring it|bring them|take it|all of them|haan|ha)\b/i.test(text.trim());
}

function isNegative(text) {
  return /^(no|nope|cancel|never mind|leave it|nahi)\b/i.test(text.trim());
}

function isGreeting(text) {
  return /^(hi|hello|hey|namaste|good morning|good afternoon|good evening|hola)\b/i.test(text.trim());
}

function isAppendPhrase(text) {
  return /\b(also|additionally|plus|one more|and also|along with)\b/i.test(text);
}

function splitProductClauses(text) {
  // Split cleanly on commas, "and", "plus", "&", "also" while avoiding breaking "Fruit & Nut"
  return text
    .replace(/\b(please|can you|could you|i want|i need|bring me|give me|get me|fetch me|also bring|also give|also get|also)\b/gi, " ")
    .split(/(?:,|\band\b|\bplus\b|\bwith\b|;)/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

class ShopkeeperAI {
  constructor(inventory) {
    this.inventory = inventory;
    this.resetContext();
  }

  resetContext() {
    this.context = {
      pendingCandidates: null,
      pendingQty: 1,
      pendingStockOffer: null,
      history: [],
    };
  }

  _findMatches(text) {
    const t = text.toLowerCase();
    const items = this.inventory.getAll();
    const scored = [];
    for (const item of items) {
      let score = 0;
      const nameL = item.name.toLowerCase();
      const brandL = item.brand.toLowerCase();
      if (t.includes(nameL)) score += 10;
      if (t.includes(brandL) && brandL.length > 2) score += 6;
      for (const alias of item.aliases || []) {
        if (t.includes(alias.toLowerCase())) {
          score = Math.max(score, alias.includes(" ") ? 8 : 5);
        }
      }
      if (t.includes(item.category.toLowerCase())) score = Math.max(score, 4);
      if (item.id === "tata_salt" && /\bnamak\b/.test(t)) score = Math.max(score, 6);
      if (item.id.includes("atta") && /\b(atta|aata|flour)\b/.test(t)) score = Math.max(score, 6);
      if (item.id === "fortune_oil" && /\b(oil|tel)\b/.test(t)) score = Math.max(score, 6);
      if (item.category === "cold drinks" && /\b(drink|drinks|cold drink|soda|beverage|water)\b/.test(t)) score = Math.max(score, 5);
      if (item.category === "biscuits" && /\b(biscuit|biscuits|cookie)\b/.test(t)) score = Math.max(score, 6);
      if (score > 0) scored.push({ item, score });
    }
    if (!scored.length) return [];
    const maxScore = Math.max(...scored.map((s) => s.score));
    return scored.filter((s) => s.score === maxScore).map((s) => s.item);
  }

  _orderBatchStops(stops) {
    return stops.slice().sort((a, b) => {
      const oa = AISLE_ORDER[a.product.aisle] ?? 9;
      const ob = AISLE_ORDER[b.product.aisle] ?? 9;
      if (oa !== ob) return oa - ob;
      return a.product.standPos[2] - b.product.standPos[2];
    });
  }

  _formatBatchSummary(stops) {
    return stops.map((s) => {
      const u = s.quantity === 1 ? s.product.unit : `${s.product.unit}s`;
      return `${s.quantity} ${u} of ${s.product.name} (${s.product.variant})`;
    }).join(", ");
  }

  handleMessage(rawMessage) {
    const text = String(rawMessage || "").trim();
    if (!text) {
      return { reply: "Hello! Tell me which grocery items you need and I'll bring them in one trip.", action: "none" };
    }

    this.context.history.push({ role: "user", text });

    // 1. Negative / cancel
    if (isNegative(text) && (this.context.pendingCandidates || this.context.pendingStockOffer)) {
      this.context.pendingCandidates = null;
      this.context.pendingStockOffer = null;
      return { reply: "No problem! Let me know whenever you need anything else.", action: "none" };
    }

    // 2. Confirm partial stock offer
    if (this.context.pendingStockOffer && isAffirmative(text)) {
      const { id, available } = this.context.pendingStockOffer;
      const item = this.inventory.getById(id);
      this.context.pendingStockOffer = null;
      if (item && available > 0) {
        const qty = Math.min(available, item.stock);
        const dropPositions = Array.from({ length: qty }, () => this.inventory.getNextCounterDrop());
        const stops = [{ product: item, productId: item.id, quantity: qty, dropPositions }];
        return {
          reply: `Sure! Let me get ${this._formatBatchSummary(stops)} right now.`,
          action: "retrieve_batch",
          append: isAppendPhrase(text),
          stops,
          product: item,
          productId: item.id,
          quantity: qty,
          dropPositions,
        };
      }
    }

    // 3. Follow-up clarification answer ("the big packet", "Dove", etc.)
    if (this.context.pendingCandidates && this.context.pendingCandidates.length > 0) {
      const cands = this.context.pendingCandidates.map((id) => this.inventory.getById(id)).filter(Boolean);
      const sizePref = detectSizePreference(text);
      let chosen = sizePref ? cands.find((c) => c.sizeGroup === sizePref) : null;
      if (!chosen) {
        const tl = text.toLowerCase();
        chosen = cands.find((c) => tl.includes(c.brand.toLowerCase()) || tl.includes(c.variant.toLowerCase()) || tl.includes(c.name.toLowerCase())) || null;
      }
      if (chosen) {
        const qty = /\b(\d+|one|two|three|four|five)\b/i.test(text) ? parseQuantity(text) : this.context.pendingQty;
        this.context.pendingCandidates = null;
        if (qty > chosen.stock) {
          this.context.pendingStockOffer = { id: chosen.id, available: chosen.stock };
          return {
            reply: `We have only ${chosen.stock} of ${chosen.name} (${chosen.variant}) available. Would you like ${chosen.stock === 1 ? "that one" : `all ${chosen.stock}`}?`,
            action: "ask_stock",
          };
        }
        const dropPositions = Array.from({ length: qty }, () => this.inventory.getNextCounterDrop());
        const stops = [{ product: chosen, productId: chosen.id, quantity: qty, dropPositions }];
        return {
          reply: `Sure! I'll bring ${this._formatBatchSummary(stops)}.`,
          action: "retrieve_batch",
          append: isAppendPhrase(text),
          stops,
          product: chosen,
          productId: chosen.id,
          quantity: qty,
          dropPositions,
        };
      }
    }

    // 4. Greeting
    if (isGreeting(text)) {
      return {
        reply: "Hello! Welcome to our store. Tell me everything you need in one message — e.g., \"two packets of Parle-G, one Fortune oil and one Maggi\" — and I'll collect them all in one trip!",
        action: "greet",
      };
    }

    // 5. Question-only query ("Do you have cold drinks?", "Show me biscuits")
    if (isQuestionOnly(text)) {
      const matches = this._findMatches(text);
      if (!matches.length) {
        return {
          reply: "Sorry, we don't have that product in our shop right now.",
          action: "not_found",
        };
      }
      const list = matches.map((m) => `${m.name} (${m.variant} — ${m.stock} left)`).join(", ");
      this.context.pendingCandidates = matches.map((m) => m.id);
      this.context.pendingQty = 1;
      return {
        reply: `Yes! We currently have: ${list}. Would you like me to bring any of these?`,
        action: "list",
        matches: matches.map((m) => m.id),
      };
    }

    // 6. MULTI-PRODUCT CLAUSE PARSING
    const clauses = splitProductClauses(text);
    const resolvedStops = [];
    const unresolved = [];
    const ambiguous = [];
    const shortStock = [];
    const seenIds = new Map();

    for (const clause of clauses) {
      const matches = this._findMatches(clause);
      if (matches.length === 0) {
        // Ignore tiny filler fragments
        if (clause.split(/\s+/).length >= 2) unresolved.push(clause);
        continue;
      }

      const qty = parseQuantity(clause);
      const sizePref = detectSizePreference(clause);
      let picked = null;

      if (matches.length === 1) {
        picked = matches[0];
      } else if (sizePref) {
        picked = matches.find((m) => m.sizeGroup === sizePref) || null;
      }

      if (!picked && matches.length > 1) {
        ambiguous.push({ clause, matches, qty });
        continue;
      }

      if (picked.stock <= 0) {
        unresolved.push(`${picked.name} (${picked.variant} — out of stock)`);
        continue;
      }

      const prevQty = seenIds.get(picked.id) || 0;
      const newQty = prevQty + qty;
      if (newQty > picked.stock) {
        shortStock.push({ item: picked, requested: newQty, available: picked.stock });
        continue;
      }

      seenIds.set(picked.id, newQty);
      const existing = resolvedStops.find((s) => s.productId === picked.id);
      if (existing) {
        existing.quantity = newQty;
      } else {
        resolvedStops.push({ product: picked, productId: picked.id, quantity: qty });
      }
    }

    // Handle pure ambiguous single request cleanly
    if (resolvedStops.length === 0 && ambiguous.length > 0 && shortStock.length === 0) {
      const first = ambiguous[0];
      this.context.pendingCandidates = first.matches.map((m) => m.id);
      this.context.pendingQty = first.qty;
      const opts = first.matches.map((m) => `${m.name} (${m.variant})`).join(", or ");
      return {
        reply: `We have ${opts}. Which one would you like me to bring?`,
        action: "clarify",
      };
    }

    // Handle pure short-stock request honestly
    if (resolvedStops.length === 0 && shortStock.length > 0) {
      const s = shortStock[0];
      this.context.pendingStockOffer = { id: s.item.id, available: s.available };
      const u = s.available === 1 ? s.item.unit : `${s.item.unit}s`;
      return {
        reply: `We have only ${s.available} ${u} of ${s.item.name} (${s.item.variant}) available right now. Would you like me to bring ${s.available === 1 ? "that one" : `all ${s.available}`}?`,
        action: "ask_stock",
      };
    }

    if (resolvedStops.length === 0) {
      return {
        reply: "Sorry, we don't have that product in our shop right now. You can ask for Parle-G, Maggi, Kurkure, Dove or Pantene shampoo, Colgate, Dettol, Surf Excel, Fortune oil, Tata Salt, Tata Tea, Red Label, Kellogg's, Nestlé Muesli, Aashirvaad Atta, Basmati Rice, Coca-Cola, or Sprite.",
        action: "not_found",
      };
    }

    // Sort stops for ONE optimal collision-free trip!
    const ordered = this._orderBatchStops(resolvedStops).map((s) => ({
      ...s,
      dropPositions: Array.from({ length: s.quantity }, () => this.inventory.getNextCounterDrop()),
    }));

    const notes = [];
    if (ambiguous.length > 0) {
      notes.push(`Please specify which variant you want for ${ambiguous.map((a) => a.clause).join(", ")}.`);
    }
    if (shortStock.length > 0) {
      notes.push(...shortStock.map((s) => `Only ${s.available} of ${s.item.name} left (you asked for ${s.requested}).`));
    }
    if (unresolved.length > 0) {
      notes.push(`Unavailable: ${unresolved.join(", ")}.`);
    }

    const tripNote = ordered.length > 1 ? " I'll collect all of them in one trip!" : "";
    const extra = notes.length ? ` (${notes.join(" ")})` : "";
    const append = isAppendPhrase(text);

    return {
      reply: `Sure! Let me get ${this._formatBatchSummary(ordered)}.${tripNote}${extra}`,
      action: "retrieve_batch",
      append,
      stops: ordered,
      // Backward compatibility fields for single item consumers
      product: ordered[0].product,
      productId: ordered[0].productId,
      quantity: ordered[0].quantity,
      dropPositions: ordered[0].dropPositions,
    };
  }
}

module.exports = { ShopkeeperAI };
