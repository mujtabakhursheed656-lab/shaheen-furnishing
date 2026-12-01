const CATEGORIES = ["All", "Carpets", "Pillows", "Curtains", "Bedsheets", "Rugs"];

let state = {
  category: "All",
  search: "",
  sort: "featured",
  cart: JSON.parse(localStorage.getItem("sf_cart") || "[]"),
  products: [],
  shop: {}
};
let activeQuickViewId = null;
let selectedQvColor = "Default";

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatPrice(num) {
  return "Rs " + Number(num).toLocaleString("en-IN");
}

function getFinalPrice(p) {
  const disc = Number(p.discount_percent || 0);
  if (disc > 0 && disc < 100) {
    return Math.round(Number(p.price) * (1 - disc / 100));
  }
  return Number(p.price);
}

function getOrderItemImage(item) {
  if (item.image) return item.image;
  const prod = state.products.find(p => Number(p.id) === Number(item.id));
  if (!prod) return "/static/images/shop-interior.jpg";
  if (item.color && prod.color_images && prod.color_images[item.color]) {
    return prod.color_images[item.color];
  }
  return prod.image || "/static/images/shop-interior.jpg";
}

function renderOrderItemThumbs(items) {
  return (items || []).map(i => `
    <div class="flex items-center gap-2.5 bg-espresso-900/80 card-border rounded-xl p-2">
      <img src="${getOrderItemImage(i)}" alt="${i.name}" class="w-11 h-11 rounded-lg object-cover shrink-0" />
      <div class="min-w-0">
        <div class="text-xs font-semibold text-white truncate">${i.qty}x ${i.name}</div>
        <div class="text-[11px] text-[#c5b8a8]">${i.color || "Standard"} • ${i.size || "Standard"}</div>
      </div>
    </div>
  `).join("");
}

function showToast(msg) {
  const toastEl = document.getElementById("toast");
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2500);
}

function saveCart() {
  localStorage.setItem("sf_cart", JSON.stringify(state.cart));
}

function applyShopInfo() {
  if (!state.shop.phone) return;
  const cleanTel = state.shop.phone.replace(/\s+/g, "");
  document.querySelectorAll("[data-shop-phone-text]").forEach(el => { el.textContent = state.shop.phone; });
  document.querySelectorAll("[data-shop-phone-link]").forEach(el => { el.href = "tel:" + cleanTel; });
  document.querySelectorAll("[data-shop-hours]").forEach(el => { el.textContent = state.shop.hours; });
  document.querySelectorAll("[data-shop-address]").forEach(el => { el.textContent = state.shop.address; });
  document.querySelectorAll("[data-shop-delivery]").forEach(el => { el.textContent = state.shop.delivery; });
}

function renderCategories() {
  const el = document.getElementById("categoryPills");
  if (!el) return;
  const dynamicCats = ["All", ...new Set([...CATEGORIES.slice(1), ...state.products.map(p => p.category).filter(Boolean)])];
  el.innerHTML = dynamicCats.map(cat => {
    const active = state.category === cat;
    return `<button type="button" data-cat="${cat}" class="shrink-0 px-5 py-2 rounded-full text-sm font-medium transition ${
      active
        ? "bg-crimson-600 text-white shadow"
        : "bg-espresso-900 card-border text-[#d9cfc2] hover:text-white hover:border-white/30"
    }">${cat}</button>`;
  }).join("");
}

function getFilteredProducts() {
  let list = state.products.filter(p => {
    const catOk = state.category === "All" || p.category === state.category;
    const q = state.search.trim().toLowerCase();
    const matchSearch = !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || (p.description || "").toLowerCase().includes(q);
    return catOk && matchSearch;
  });
  if (state.sort === "price-asc") list.sort((a, b) => getFinalPrice(a) - getFinalPrice(b));
  else if (state.sort === "price-desc") list.sort((a, b) => getFinalPrice(b) - getFinalPrice(a));
  else if (state.sort === "rating") list.sort((a, b) => b.rating - a.rating);
  return list;
}

function renderProducts() {
  const grid = document.getElementById("productsGrid");
  const countLabel = document.getElementById("itemsCountLabel");
  const emptyEl = document.getElementById("emptyState");
  if (!grid) return;

  const items = getFilteredProducts();
  if (countLabel) countLabel.textContent = `${items.length} item${items.length === 1 ? "" : "s"} shown`;

  if (items.length === 0) {
    grid.innerHTML = "";
    if (emptyEl) emptyEl.classList.remove("hidden");
    return;
  }
  if (emptyEl) emptyEl.classList.add("hidden");

  grid.innerHTML = items.map(p => {
    const disc = Number(p.discount_percent || 0);
    const finalPrice = getFinalPrice(p);
    const topLeftBadge = disc > 0
      ? `<span class="absolute top-3 left-3 bg-emerald-500 text-espresso-950 text-xs font-bold px-3 py-1 rounded-full shadow">${disc}% OFF</span>`
      : (p.badge ? `<span class="absolute top-3 left-3 bg-ochre-400 text-espresso-950 text-xs font-bold px-3 py-1 rounded-full shadow">${p.badge}</span>` : "");

    const offerLine = p.offer_text
      ? `<div class="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold tracking-wide uppercase text-ochre-400 bg-gradient-to-r from-crimson-600/35 to-ochre-400/20 border border-ochre-400/60 rounded-xl px-3.5 py-1.5 mb-3 w-fit shadow"><span>✦</span><span>${p.offer_text}</span></div>`
      : "";

    const priceHtml = disc > 0
      ? `<div class="flex items-baseline gap-3 mb-4"><span class="text-2xl font-extrabold text-emerald-400">${formatPrice(finalPrice)}</span><span class="text-base font-semibold text-[#b8ab9c] line-through decoration-rose-500 decoration-2">${formatPrice(p.price)}</span></div>`
      : `<div class="text-lg font-bold text-white mb-4">${formatPrice(p.price)}</div>`;

    return `
    <article class="bg-espresso-850 card-border rounded-3xl overflow-hidden flex flex-col shadow-lg">
      <div class="relative h-56 overflow-hidden">
        <img src="${p.image || '/static/images/shop-interior.jpg'}" alt="${p.name}" class="w-full h-full object-cover hover:scale-105 transition duration-500" />
        ${topLeftBadge}
        <span class="absolute top-3 right-3 bg-black/70 text-white text-xs font-medium px-3 py-1 rounded-full">${p.category}</span>
      </div>
      <div class="p-5 flex-1 flex flex-col">
        <div class="flex items-center gap-1.5 text-xs mb-2">
          <span class="text-ochre-400">★</span>
          <span class="font-bold text-white">${Number(p.rating || 4.8).toFixed(1)}</span>
          <span class="text-[#9e9182]">(${p.reviews || 12})</span>
        </div>
        <h3 class="font-serif font-bold text-xl text-white mb-1.5">${p.name}</h3>
        ${offerLine}
        <p class="text-sm text-[#c5b8a8] leading-relaxed mb-4 flex-1">${p.description || ""}</p>
        ${priceHtml}
        <div class="flex items-center gap-2.5">
          <button type="button" data-add-id="${p.id}" class="flex-1 bg-crimson-600 hover:bg-crimson-500 transition text-white text-sm font-semibold py-2.5 px-4 rounded-full">
            Add to Cart
          </button>
          <button type="button" data-qv-id="${p.id}" class="inline-flex items-center justify-center gap-1.5 bg-espresso-900 hover:bg-espresso-800 card-border transition text-white text-sm font-medium py-2.5 px-4 rounded-full">
            <span>Quick View</span>
          </button>
        </div>
      </div>
    </article>`;
  }).join("");
}

function addToCart(productId, options = {}) {
  const product = state.products.find(p => p.id === productId);
  if (!product) return;
  const color = options.color || "Standard Colour";
  const isCarpet = product.category === "Carpets" || product.category === "Rugs";
  const size = options.size || (isCarpet ? "6 ft x 9 ft" : "Standard");
  const cartKey = `${productId}__${color}__${size}`;
  const colorImg = (product.color_images && product.color_images[color]) ? product.color_images[color] : product.image;
  const unitPrice = getFinalPrice(product);

  const existing = state.cart.find(item => item.cartKey === cartKey);
  if (existing) existing.qty += 1;
  else state.cart.push({ ...product, price: unitPrice, image: colorImg, cartKey, color, size, qty: 1 });
  saveCart();
  updateCartUI();
  showToast(`${product.name} (${color}, ${size}) added`);
}

async function renderLastOrderTracker(orderId, container) {
  try {
    const tok = localStorage.getItem("sf_last_order_token") || "";
    const res = await fetch(`/api/orders/${orderId}/status?token=${encodeURIComponent(tok)}`);
    if (!res.ok) {
      container.innerHTML = `<p class="text-sm text-[#c5b8a8] text-center py-10">Your basket is empty. Add carpets, cushions, or curtains to place an order.</p>`;
      return;
    }
    const order = await res.json();
    const steps = ["Ordered", "Shipped", "Out for delivery", "Delivered"];
    let activeIdx = steps.indexOf(order.status);
    if (activeIdx === -1) activeIdx = 0;

    if (order.status === "Cancelled") {
      container.innerHTML = `
        <div class="bg-rose-950/50 border border-rose-500/40 rounded-2xl p-4 text-xs text-rose-200 space-y-2">
          <div class="font-bold text-sm">Order #${order.id} Cancelled</div>
          <div class="space-y-2">${renderOrderItemThumbs(order.items)}</div>
        </div>`;
      return;
    }

    const pct = (activeIdx / (steps.length - 1)) * 100;
    container.innerHTML = `
      <div class="bg-espresso-850 card-border rounded-2xl p-4 space-y-4">
        <div class="flex items-center justify-between">
          <div>
            <div class="text-xs text-[#9e9182]">Order #${order.id} • ${order.customer_name}</div>
            <div class="font-serif font-bold text-base text-white">Live Order Tracking</div>
          </div>
          <span class="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">${steps[activeIdx]}</span>
        </div>

        <!-- Ordered Product Photos (Exact Selected Colour) Above Tracker Line -->
        <div class="space-y-2">
          ${renderOrderItemThumbs(order.items)}
        </div>

        <div class="relative pt-2 pb-1">
          <div class="absolute top-5 left-4 right-4 h-1 bg-espresso-950 rounded-full">
            <div class="h-1 bg-emerald-400 rounded-full transition-all duration-500" style="width: ${pct}%"></div>
          </div>
          <div class="relative grid grid-cols-4 gap-1 text-center">
            ${steps.map((step, i) => {
              const done = i <= activeIdx;
              return `
              <div class="flex flex-col items-center">
                <div class="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold border-2 ${
                  done ? "bg-emerald-500 border-emerald-400 text-espresso-950" : "bg-espresso-900 border-white/20 text-[#9e9182]"
                }">${done ? "✓" : i + 1}</div>
                <span class="text-[10px] mt-1.5 leading-tight font-medium ${done ? "text-white" : "text-[#9e9182]"}">${step}</span>
              </div>`;
            }).join("")}
          </div>
        </div>

        <div class="text-xs font-bold text-white border-t border-white/10 pt-2.5 flex justify-between">
          <span>Order Total</span>
          <span class="text-ochre-400">${formatPrice(order.total_amount)}</span>
        </div>
      </div>`;
  } catch {
    container.innerHTML = `<p class="text-sm text-[#c5b8a8] text-center py-10">Your basket is empty. Add carpets, cushions, or curtains to place an order.</p>`;
  }
}

function updateCartUI() {
  const totalQty = state.cart.reduce((s, i) => s + i.qty, 0);
  const badge = document.getElementById("cartCountBadge");
  if (badge) badge.textContent = totalQty;
  const mobBadge = document.getElementById("mobileCartCountBadge");
  if (mobBadge) mobBadge.textContent = totalQty;

  const container = document.getElementById("cartItemsContainer");
  const totalEl = document.getElementById("cartTotalText");
  if (!container || !totalEl) return;

  if (state.cart.length === 0) {
    const lastId = localStorage.getItem("sf_last_order_id");
    if (lastId) {
      container.innerHTML = `<p class="text-xs text-[#c5b8a8] text-center py-6">Loading your order status...</p>`;
      renderLastOrderTracker(lastId, container);
    } else {
      container.innerHTML = `<p class="text-sm text-[#c5b8a8] text-center py-10">Your basket is empty. Add carpets, cushions, or curtains to place an order.</p>`;
    }
    totalEl.textContent = "Rs 0";
    return;
  }

  const total = state.cart.reduce((s, i) => s + i.price * i.qty, 0);
  totalEl.textContent = formatPrice(total);
  container.innerHTML = state.cart.map((item, idx) => `
    <div class="bg-espresso-850 card-border rounded-2xl p-3.5 flex items-center gap-3">
      <img src="${item.image || '/static/images/shop-interior.jpg'}" alt="${item.name}" class="w-16 h-16 rounded-xl object-cover shrink-0" />
      <div class="flex-1 min-w-0">
        <div class="font-semibold text-sm text-white truncate">${item.name}</div>
        <div class="text-[11px] text-[#c5b8a8]">${item.color || "Standard"} • ${item.size || "Standard"}</div>
        <div class="text-xs text-ochre-400 mt-0.5">${formatPrice(item.price)}</div>
        <div class="flex items-center gap-2 mt-2">
          <button type="button" data-qty-delta="-1" data-cart-idx="${idx}" class="w-6 h-6 rounded-full bg-espresso-900 card-border text-xs text-white">−</button>
          <span class="text-xs font-semibold text-white">${item.qty}</span>
          <button type="button" data-qty-delta="1" data-cart-idx="${idx}" class="w-6 h-6 rounded-full bg-espresso-900 card-border text-xs text-white">+</button>
        </div>
      </div>
      <button type="button" data-remove-idx="${idx}" class="text-xs text-[#c5b8a8] hover:text-white px-2">Remove</button>
    </div>
  `).join("");
}

function readImageAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function renderQvSlide(idx) {
  const slides = window.__qvSlides || [];
  if (!slides.length) return;
  window.__qvIdx = (idx + slides.length) % slides.length;
  const cur = slides[window.__qvIdx];
  selectedQvColor = cur.color;
  const imgEl = document.getElementById("qvImage");
  if (imgEl) imgEl.src = cur.image;
  const badgeEl = document.getElementById("qvColorBadge");
  if (badgeEl) badgeEl.textContent = cur.color;

  const btnWrap = document.getElementById("qvColorButtons");
  if (btnWrap) {
    btnWrap.innerHTML = slides.map((s, i) => `
      <button type="button" data-slide-idx="${i}" class="px-2.5 py-1 rounded-full text-xs transition ${
        i === window.__qvIdx
          ? "bg-crimson-600 text-white border border-white"
          : "bg-espresso-800 text-[#d9cfc2] card-border"
      }">${s.color}</button>
    `).join("");
  }
}

async function loadQuickViewReviews(productId) {
  const listEl = document.getElementById("qvReviewsList");
  const formEl = document.getElementById("qvReviewForm");
  const lockEl = document.getElementById("qvReviewLockedMsg");
  if (!listEl) return;

  try {
    const res = await fetch(`/api/products/${productId}/reviews`);
    if (!res.ok) return;
    const data = await res.json();

    if (formEl && lockEl) {
      formEl.classList.toggle("hidden", !data.can_review);
      lockEl.classList.toggle("hidden", data.can_review);
    }

    listEl.innerHTML = data.reviews.length === 0
      ? `<p class="text-xs text-[#9e9182]">No reviews yet.</p>`
      : data.reviews.map(r => `
        <div class="bg-espresso-950/60 card-border rounded-xl p-2.5 text-xs">
          <div class="flex items-center justify-between">
            <span class="font-bold text-white">${r.customer_name} <span class="text-emerald-400 font-normal">✓ Verified Buyer</span></span>
            <span class="text-ochre-400 font-bold">${"★".repeat(r.rating)}</span>
          </div>
          <p class="text-[#c5b8a8] mt-1">${r.comment}</p>
        </div>`).join("");
  } catch {}
}

async function loadOwnerDashboardData() {
  const ordersEl = document.getElementById("ownerOrdersList");
  const enqEl = document.getElementById("ownerEnquiriesList");
  const prodEl = document.getElementById("ownerProductsList");
  if (!ordersEl || !enqEl || !prodEl) return;

  const [ordRes, enqRes] = await Promise.all([fetch("/api/orders"), fetch("/api/enquiries")]);
  if (ordRes.ok) {
    const orders = await ordRes.json();
    ordersEl.innerHTML = orders.length === 0
      ? `<p class="text-xs text-[#9e9182] bg-espresso-950/50 rounded-xl p-4">No customer orders yet.</p>`
      : orders.map(o => `
        <div class="bg-espresso-950/60 card-border rounded-2xl p-4 space-y-3 text-sm">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div class="font-bold text-white">#${o.id} ${o.customer_name} • <span class="text-ochre-400">${o.phone}</span></div>
              <div class="text-xs text-[#9e9182]">${o.address || "Pickup / Local delivery"} • ${o.created_at || ""}</div>
            </div>
            <select data-order-status="${o.id}" class="bg-espresso-900 card-border rounded-xl px-3 py-1.5 text-xs text-white">
              ${["Ordered", "Shipped", "Out for delivery", "Delivered", "Cancelled"].map(s => `<option value="${s}" ${o.status === s ? "selected" : ""}>${s}</option>`).join("")}
            </select>
          </div>
          <div class="space-y-2">${renderOrderItemThumbs(o.items)}</div>
          <div class="text-sm font-bold text-white">Total: ${formatPrice(o.total_amount)}</div>
        </div>`).join("");
  }

  if (enqRes.ok) {
    const enquiries = await enqRes.json();
    enqEl.innerHTML = enquiries.length === 0
      ? `<p class="text-xs text-[#9e9182] bg-espresso-950/50 rounded-xl p-4">No callback enquiries yet.</p>`
      : enquiries.map(e => `
        <div class="bg-espresso-950/60 card-border rounded-2xl p-4 text-sm">
          <div class="font-bold text-white">${e.name} • <span class="text-ochre-400">${e.phone}</span> <span class="text-xs font-normal text-[#9e9182]">(${e.need})</span></div>
          <p class="text-xs text-[#c5b8a8] mt-1">${e.message || "Requested a callback"}</p>
        </div>`).join("");
  }

  prodEl.innerHTML = state.products.map(p => {
    const colorMap = p.color_images || {};
    const thumbs = Object.entries(colorMap).map(([col, img]) => `
      <span class="inline-flex items-center gap-1.5 bg-espresso-900 card-border rounded-full pl-1.5 pr-2.5 py-1 text-[11px] text-white">
        <img src="${img}" alt="${col}" class="w-4 h-4 rounded-full object-cover" />
        <span>${col}</span>
        <button type="button" data-del-color="${col}" data-prod-id="${p.id}" class="text-rose-400 hover:text-rose-300 font-bold ml-0.5">×</button>
      </span>
    `).join("");

    return `
    <div class="bg-espresso-950/60 card-border rounded-2xl p-4 space-y-3 text-sm" data-edit-row="${p.id}">
      <div class="grid sm:grid-cols-12 gap-3 items-center">
        <div class="sm:col-span-2">
          <img src="${p.image || '/static/images/shop-interior.jpg'}" alt="${p.name}" class="w-20 h-16 rounded-xl object-cover card-border" />
        </div>
        <div class="sm:col-span-4 space-y-2">
          <input type="text" data-field="name" value="${p.name}" class="w-full bg-espresso-900 card-border rounded-lg px-3 py-1.5 text-xs text-white font-semibold" />
          <label class="block text-[11px] text-[#c5b8a8]">
            Main Image: <input type="file" accept="image/*" data-file-prod="${p.id}" class="text-[11px] mt-1 block w-full" />
          </label>
        </div>
        <div class="sm:col-span-3 grid grid-cols-2 gap-2">
          <div>
            <label class="block text-[11px] text-[#9e9182] mb-1">Rate (Rs)</label>
            <input type="number" min="1" data-field="price" value="${p.price}" class="w-full bg-espresso-900 card-border rounded-lg px-2.5 py-1.5 text-xs text-white font-bold" />
          </div>
          <div>
            <label class="block text-[11px] text-[#9e9182] mb-1">Discount %</label>
            <input type="number" min="0" max="90" data-field="discount_percent" value="${p.discount_percent || 0}" class="w-full bg-espresso-900 card-border rounded-lg px-2.5 py-1.5 text-xs text-emerald-400 font-bold" />
          </div>
          <div class="col-span-2">
            <input type="text" data-field="offer_text" value="${p.offer_text || ''}" placeholder="Offer label (e.g. Winter Sale)" class="w-full bg-espresso-900 card-border rounded-lg px-2.5 py-1.5 text-xs text-ochre-400" />
          </div>
        </div>
        <div class="sm:col-span-3 flex items-center justify-end gap-2">
          <button type="button" data-save-prod="${p.id}" class="bg-crimson-600 hover:bg-crimson-500 text-white text-xs font-semibold px-3.5 py-2 rounded-full">Save</button>
          <button type="button" data-del-prod="${p.id}" class="bg-espresso-800 hover:bg-espresso-700 text-xs text-[#c5b8a8] px-3 py-2 rounded-full">Delete</button>
        </div>
      </div>

      <div class="pt-2 border-t border-white/10 space-y-2">
        <div class="flex flex-wrap items-center gap-2">
          <input type="text" data-color-name="${p.id}" placeholder="Colour name (e.g. Royal Blue)" class="bg-espresso-900 card-border rounded-lg px-3 py-1.5 text-xs text-white w-44" />
          <input type="file" accept="image/*" data-color-file="${p.id}" class="text-[11px] text-[#c5b8a8]" />
          <button type="button" data-add-color="${p.id}" class="bg-ochre-400 hover:bg-ochre-500 text-espresso-950 text-xs font-bold px-3 py-1.5 rounded-full">+ Add Colour Photo</button>
        </div>
        ${thumbs ? `<div class="flex flex-wrap gap-2">${thumbs}</div>` : `<div class="text-[11px] text-[#9e9182]">No extra colour photos added yet.</div>`}
      </div>
    </div>`;
  }).join("");
}

async function loadCustomerHistory() {
  const ordersEl = document.getElementById("custOrdersList");
  const enqEl = document.getElementById("custEnquiriesList");
  if (!ordersEl || !enqEl) return;
  const res = await fetch("/api/customer/history");
  if (!res.ok) return;
  const data = await res.json();

  ordersEl.innerHTML = data.orders.length === 0
    ? `<p class="text-xs text-[#9e9182]">No orders yet.</p>`
    : data.orders.map(o => `
      <div class="bg-espresso-950/60 card-border rounded-xl p-3 text-xs space-y-2">
        <div class="flex justify-between font-bold text-white"><span>Order #${o.id} • ${formatPrice(o.total_amount)}</span><span class="text-ochre-400">${o.status}</span></div>
        <div class="space-y-1.5">${renderOrderItemThumbs(o.items)}</div>
        <div class="text-[#9e9182]">${o.created_at}</div>
      </div>`).join("");

  enqEl.innerHTML = data.enquiries.length === 0
    ? `<p class="text-xs text-[#9e9182]">No enquiries yet.</p>`
    : data.enquiries.map(e => `
      <div class="bg-espresso-950/60 card-border rounded-xl p-3 text-xs">
        <div class="font-bold text-white">${e.need} <span class="font-normal text-[#9e9182]">• ${e.created_at}</span></div>
        <div class="text-[#c5b8a8] mt-1">${e.message || "Callback requested"}</div>
      </div>`).join("");
}

function bindEvents() {
  document.getElementById("categoryPills")?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-cat]");
    if (!btn) return;
    state.category = btn.dataset.cat;
    renderCategories();
    renderProducts();
  });

  document.querySelectorAll("button[data-footer-cat]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.category = btn.dataset.footerCat;
      renderCategories();
      renderProducts();
      const shopEl = document.getElementById("shop");
      if (shopEl) shopEl.scrollIntoView({ behavior: "smooth" });
      else window.location.href = "/#shop";
    });
  });

  const searchEl = document.getElementById("searchInput");
  if (searchEl) searchEl.addEventListener("input", e => { state.search = e.target.value; renderProducts(); });

  const sortEl = document.getElementById("sortSelect");
  if (sortEl) sortEl.addEventListener("change", e => { state.sort = e.target.value; renderProducts(); });

  document.getElementById("resetFiltersBtn")?.addEventListener("click", () => {
    state.category = "All"; state.search = ""; state.sort = "featured";
    if (searchEl) searchEl.value = "";
    if (sortEl) sortEl.value = "featured";
    renderCategories(); renderProducts();
  });

  document.getElementById("productsGrid")?.addEventListener("click", (e) => {
    const addBtn = e.target.closest("button[data-add-id]");
    if (addBtn) addToCart(Number(addBtn.dataset.addId));

    const qvBtn = e.target.closest("button[data-qv-id]");
    if (qvBtn) {
      const p = state.products.find(item => item.id === Number(qvBtn.dataset.qvId));
      if (!p) return;
      activeQuickViewId = p.id;
      window.__qvSlides = [{ color: "Default", image: p.image || "/static/images/shop-interior.jpg" }]
        .concat(Object.entries(p.color_images || {}).map(([color, image]) => ({ color, image })));
      window.__qvIdx = 0;

      document.getElementById("qvCategory").textContent = p.category;
      document.getElementById("qvRating").textContent = `★ ${Number(p.rating || 4.8).toFixed(1)} (${p.reviews || 12} reviews)`;
      document.getElementById("qvTitle").textContent = p.name;
      document.getElementById("qvDesc").textContent = p.description || "";
      const disc = Number(p.discount_percent || 0);
      const finalPrice = getFinalPrice(p);
      document.getElementById("qvPrice").innerHTML = disc > 0
        ? `${formatPrice(finalPrice)} <span class="text-sm text-[#9e9182] line-through decoration-rose-500 decoration-2 font-normal">${formatPrice(p.price)}</span> <span class="text-xs text-emerald-400 font-bold">(${disc}% OFF)</span>`
        : formatPrice(p.price);

      const isCarpet = p.category === "Carpets" || p.category === "Rugs";
      document.getElementById("qvCarpetSizeBox")?.classList.toggle("hidden", !isCarpet);
      document.getElementById("qvStandardSizeBox")?.classList.toggle("hidden", isCarpet);

      const customColEl = document.getElementById("qvCustomColor");
      if (customColEl) customColEl.value = "";
      document.getElementById("qvColorStatus")?.classList.add("hidden");

      const hasMulti = window.__qvSlides.length > 1;
      document.getElementById("qvPrevImg")?.classList.toggle("hidden", !hasMulti);
      document.getElementById("qvNextImg")?.classList.toggle("hidden", !hasMulti);

      renderQvSlide(0);
      loadQuickViewReviews(p.id);
      document.getElementById("quickViewModal")?.classList.remove("hidden");
    }
  });

  document.getElementById("qvColorButtons")?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-slide-idx]");
    if (!btn) return;
    const customColEl = document.getElementById("qvCustomColor");
    if (customColEl) customColEl.value = "";
    document.getElementById("qvColorStatus")?.classList.add("hidden");
    renderQvSlide(Number(btn.dataset.slideIdx));
  });

  document.getElementById("qvPrevImg")?.addEventListener("click", () => renderQvSlide((window.__qvIdx || 0) - 1));
  document.getElementById("qvNextImg")?.addEventListener("click", () => renderQvSlide((window.__qvIdx || 0) + 1));

  let qvTouchX = 0;
  document.getElementById("qvImageWrap")?.addEventListener("touchstart", e => { qvTouchX = e.touches[0].clientX; });
  document.getElementById("qvImageWrap")?.addEventListener("touchend", e => {
    const diff = e.changedTouches[0].clientX - qvTouchX;
    if (Math.abs(diff) > 40) renderQvSlide((window.__qvIdx || 0) + (diff < 0 ? 1 : -1));
  });

  document.getElementById("qvCustomColor")?.addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    const statusEl = document.getElementById("qvColorStatus");
    if (!statusEl) return;
    if (!q) { statusEl.classList.add("hidden"); return; }

    const slides = window.__qvSlides || [];
    const matchIdx = slides.findIndex(s => s.color.toLowerCase() === q || s.color.toLowerCase().includes(q));
    statusEl.classList.remove("hidden");
    if (matchIdx !== -1) {
      renderQvSlide(matchIdx);
      statusEl.textContent = `✓ ${slides[matchIdx].color} colour is available`;
      statusEl.className = "text-xs mt-1.5 font-medium text-emerald-400";
    } else {
      statusEl.textContent = `✕ "${e.target.value.trim()}" colour is not available for this product`;
      statusEl.className = "text-xs mt-1.5 font-medium text-rose-400";
    }
  });

  document.getElementById("closeQuickViewBtn")?.addEventListener("click", () => document.getElementById("quickViewModal")?.classList.add("hidden"));
  document.getElementById("qvAddBtn")?.addEventListener("click", () => {
    if (activeQuickViewId !== null) {
      const p = state.products.find(item => item.id === activeQuickViewId);
      const isCarpet = p && (p.category === "Carpets" || p.category === "Rugs");
      const lenEl = document.getElementById("qvLength");
      const brdEl = document.getElementById("qvBreadth");
      const stdEl = document.getElementById("qvStandardSize");
      const size = isCarpet
        ? `${lenEl ? lenEl.value : 6} ft x ${brdEl ? brdEl.value : 9} ft`
        : (stdEl ? stdEl.value : "Standard");
      addToCart(activeQuickViewId, { color: selectedQvColor, size });
    }
    document.getElementById("quickViewModal")?.classList.add("hidden");
  });

  document.getElementById("qvReviewForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activeQuickViewId) return;
    const res = await fetch(`/api/products/${activeQuickViewId}/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rating: Number(document.getElementById("qvReviewRating").value),
        comment: document.getElementById("qvReviewComment").value.trim()
      })
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      e.target.reset();
      loadQuickViewReviews(activeQuickViewId);
      showToast("Thank you for your review!");
    } else {
      showToast(d.error || "Could not submit review");
    }
  });

  document.getElementById("cartItemsContainer")?.addEventListener("click", (e) => {
    const qtyBtn = e.target.closest("button[data-qty-delta]");
    if (qtyBtn) {
      const idx = Number(qtyBtn.dataset.cartIdx);
      if (state.cart[idx]) {
        state.cart[idx].qty += Number(qtyBtn.dataset.qtyDelta);
        if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
        saveCart(); updateCartUI();
      }
    }
    const remBtn = e.target.closest("button[data-remove-idx]");
    if (remBtn) {
      state.cart.splice(Number(remBtn.dataset.removeIdx), 1);
      saveCart(); updateCartUI();
    }
  });

  document.getElementById("placeOrderForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.cart.length === 0) return showToast("Add at least one item to your basket first");

    const customer_name = document.getElementById("orderCustName").value.trim();
    const phone = document.getElementById("orderCustPhone").value.trim();
    const address = document.getElementById("orderCustAddress").value.trim();
    const total_amount = state.cart.reduce((s, i) => s + i.price * i.qty, 0);
    const cleanItems = state.cart.map(i => ({
      id: i.id,
      name: i.name,
      qty: i.qty,
      price: i.price,
      color: i.color || "Standard",
      size: i.size || "Standard"
    }));

    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customer_name, phone, address, items: cleanItems, total_amount })
      });
      const ordData = await res.json().catch(() => ({}));
      if (res.ok) {
        if (ordData.order_id) { localStorage.setItem("sf_last_order_id", ordData.order_id); if (ordData.order_token) localStorage.setItem("sf_last_order_token", ordData.order_token); }
        state.cart = [];
        saveCart();
        updateCartUI();
        e.target.reset();
        const msgEl = document.getElementById("orderSuccessMsg");
        if (msgEl) {
          msgEl.textContent = `Order received for ${customer_name}! Shaheen Furnishing will call you on ${phone}.`;
          msgEl.classList.remove("hidden");
        }
        showToast("Order placed successfully");
      } else {
        showToast(ordData.error || "Could not place order");
      }
    } catch {
      showToast("Connection error. Check that py app.py is running.");
    }
  });

  document.getElementById("enquiryForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("enqName").value.trim();
    const phone = document.getElementById("enqPhone").value.trim();
    const need = document.getElementById("enqNeed").value;
    const message = document.getElementById("enqMessage").value.trim();

    const res = await fetch("/api/enquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, phone, need, message })
    });
    if (res.ok) {
      const box = document.getElementById("enquirySuccessBox");
      if (box) {
        box.textContent = `Thank you, ${name}! Your ${need} enquiry has been noted for ${phone}.`;
        box.classList.remove("hidden");
      }
      e.target.reset();
      showToast("Enquiry submitted");
    }
  });

  // Unified Account & Private Owner Registration
  document.getElementById("custTabLoginBtn")?.addEventListener("click", () => {
    document.getElementById("unifiedLoginForm")?.classList.remove("hidden");
    document.getElementById("unifiedRegBox")?.classList.add("hidden");
    document.getElementById("custTabLoginBtn").className = "flex-1 py-2 rounded-full text-sm font-semibold bg-crimson-600 text-white transition";
    document.getElementById("custTabRegBtn").className = "flex-1 py-2 rounded-full text-sm font-semibold text-[#c5b8a8] hover:text-white transition";
  });

  document.getElementById("custTabRegBtn")?.addEventListener("click", () => {
    document.getElementById("unifiedLoginForm")?.classList.add("hidden");
    document.getElementById("unifiedRegBox")?.classList.remove("hidden");
    document.getElementById("custTabRegBtn").className = "flex-1 py-2 rounded-full text-sm font-semibold bg-ochre-400 text-espresso-950 transition";
    document.getElementById("custTabLoginBtn").className = "flex-1 py-2 rounded-full text-sm font-semibold text-[#c5b8a8] hover:text-white transition";
  });

  document.getElementById("unifiedLoginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: document.getElementById("uLoginId").value.trim(),
        password: document.getElementById("uLoginPw").value
      })
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) window.location.href = d.redirect;
    else {
      const err = document.getElementById("uLoginErr");
      if (err) { err.textContent = d.error || "Invalid login."; err.classList.remove("hidden"); }
    }
  });

  document.getElementById("custRegForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await fetch("/api/customer/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: document.getElementById("custRegName").value.trim(),
        phone: document.getElementById("custRegPhone").value.trim(),
        email: document.getElementById("custRegEmail").value.trim(),
        address: document.getElementById("custRegAddr").value.trim(),
        password: document.getElementById("custRegPw").value
      })
    });
    if (res.ok) window.location.reload();
    else {
      const d = await res.json().catch(() => ({}));
      const err = document.getElementById("custRegErr");
      if (err) { err.textContent = d.error || "Could not create account."; err.classList.remove("hidden"); }
    }
  });

  document.getElementById("custLogoutBtn")?.addEventListener("click", async () => {
    await fetch("/api/customer/logout", { method: "POST" });
    window.location.reload();
  });

  document.getElementById("privateOwnerRegForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await fetch("/api/owner/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: document.getElementById("pOwnerName").value.trim(),
        username: document.getElementById("pOwnerUser").value.trim(),
        password: document.getElementById("pOwnerPw").value,
        admin_key: document.getElementById("pOwnerKey").value.trim()
      })
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) window.location.href = "/owner";
    else {
      const err = document.getElementById("pOwnerErr");
      if (err) { err.textContent = d.error || "Unauthorized or invalid details."; err.classList.remove("hidden"); }
    }
  });

  // Owner Portal Events
  document.getElementById("ownerLoginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await fetch("/api/owner/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: document.getElementById("loginUsername").value.trim(),
        password: document.getElementById("loginPassword").value
      })
    });
    if (res.ok) window.location.reload();
    else {
      const d = await res.json().catch(() => ({}));
      const err = document.getElementById("loginError");
      if (err) { err.textContent = d.error || "Invalid login."; err.classList.remove("hidden"); }
    }
  });

  document.getElementById("ownerLogoutBtn")?.addEventListener("click", async () => {
    await fetch("/api/owner/logout", { method: "POST" });
    window.location.reload();
  });

  document.querySelectorAll(".dash-tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.dashTab;
      document.querySelectorAll(".dash-tab-btn").forEach(b => {
        b.className = b === btn
          ? "dash-tab-btn px-3 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-crimson-600 text-white shadow transition text-center"
          : "dash-tab-btn px-3 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-espresso-800 text-[#c5b8a8] hover:text-white transition text-center";
      });
      document.getElementById("dashOrdersTab")?.classList.toggle("hidden", target !== "orders");
      document.getElementById("dashProductsTab")?.classList.toggle("hidden", target !== "products");
      document.getElementById("dashSettingsTab")?.classList.toggle("hidden", target !== "settings");
    });
  });

  document.getElementById("ownerOrdersList")?.addEventListener("change", async (e) => {
    const sel = e.target.closest("select[data-order-status]");
    if (!sel) return;
    await fetch(`/api/orders/${sel.dataset.orderStatus}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: sel.value })
    });
    showToast(`Order marked ${sel.value}`);
  });

  document.getElementById("ownerProductsList")?.addEventListener("click", async (e) => {
    const saveBtn = e.target.closest("button[data-save-prod]");
    if (saveBtn) {
      const id = Number(saveBtn.dataset.saveProd);
      const row = document.querySelector(`[data-edit-row="${id}"]`);
      const name = row.querySelector('[data-field="name"]').value.trim();
      const price = Number(row.querySelector('[data-field="price"]').value);
      const discount_percent = Number(row.querySelector('[data-field="discount_percent"]').value || 0);
      const offer_text = row.querySelector('[data-field="offer_text"]').value.trim();
      const fileInput = row.querySelector(`[data-file-prod="${id}"]`);
      const prod = state.products.find(p => p.id === id);
      let image = prod ? prod.image : "/static/images/shop-interior.jpg";
      if (fileInput.files && fileInput.files[0]) image = await readImageAsDataURL(fileInput.files[0]);

      const res = await fetch(`/api/products/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, price, discount_percent, offer_text, image })
      });
      if (res.ok) {
        const updated = await res.json();
        if (prod) Object.assign(prod, updated);
        renderProducts();
        loadOwnerDashboardData();
        showToast("Product & offer saved");
      }
    }

    const delBtn = e.target.closest("button[data-del-prod]");
    if (delBtn) {
      const id = Number(delBtn.dataset.delProd);
      await fetch(`/api/products/${id}`, { method: "DELETE" });
      state.products = state.products.filter(p => p.id !== id);
      renderProducts();
      loadOwnerDashboardData();
      showToast("Product deleted");
    }

    const addColBtn = e.target.closest("button[data-add-color]");
    if (addColBtn) {
      const id = Number(addColBtn.dataset.addColor);
      const prod = state.products.find(p => p.id === id);
      const colName = document.querySelector(`[data-color-name="${id}"]`).value.trim();
      const colFile = document.querySelector(`[data-color-file="${id}"]`);
      if (!prod || !colName || !colFile.files || !colFile.files[0]) {
        return showToast("Enter a colour name and choose an image");
      }
      const imgData = await readImageAsDataURL(colFile.files[0]);
      const updatedMap = { ...(prod.color_images || {}), [colName]: imgData };
      const res = await fetch(`/api/products/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ color_images: updatedMap })
      });
      if (res.ok) {
        prod.color_images = updatedMap;
        loadOwnerDashboardData();
        showToast(`${colName} photo added!`);
      }
    }

    const delColBtn = e.target.closest("button[data-del-color]");
    if (delColBtn) {
      const id = Number(delColBtn.dataset.prodId);
      const col = delColBtn.dataset.delColor;
      const prod = state.products.find(p => p.id === id);
      if (!prod) return;
      const updatedMap = { ...(prod.color_images || {}) };
      delete updatedMap[col];
      const res = await fetch(`/api/products/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ color_images: updatedMap })
      });
      if (res.ok) {
        prod.color_images = updatedMap;
        loadOwnerDashboardData();
        showToast(`${col} removed`);
      }
    }
  });

  document.getElementById("addProductForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fileInput = document.getElementById("newProdFile");
    let image = "/static/images/shop-interior.jpg";
    if (fileInput.files && fileInput.files[0]) image = await readImageAsDataURL(fileInput.files[0]);

    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: document.getElementById("newProdName").value.trim(),
        category: document.getElementById("newProdCat").value.trim(),
        price: Number(document.getElementById("newProdPrice").value),
        badge: document.getElementById("newProdBadge").value.trim(),
        description: document.getElementById("newProdDesc").value.trim(),
        image
      })
    });
    if (res.ok) {
      state.products.push(await res.json());
      e.target.reset();
      renderCategories();
      renderProducts();
      loadOwnerDashboardData();
      showToast("New product added");
    }
  });

  document.getElementById("shopSettingsForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await fetch("/api/shop", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone: document.getElementById("setPhone").value.trim(),
        hours: document.getElementById("setHours").value.trim(),
        address: document.getElementById("setAddress").value.trim(),
        delivery: document.getElementById("setDelivery").value.trim()
      })
    });
    if (res.ok) {
      state.shop = await res.json();
      applyShopInfo();
      showToast("Shop contact details updated!");
    }
  });
}

async function boot() {
  bindEvents();
  try {
    const [shopRes, prodRes] = await Promise.all([fetch("/api/shop"), fetch("/api/products")]);
    if (shopRes.ok) state.shop = await shopRes.json();
    if (prodRes.ok) {
      const data = await prodRes.json();
      state.products = data.products || [];
    }
  } catch (err) {
    console.error("Failed to load initial data:", err);
  }
  applyShopInfo();
  renderCategories();
  renderProducts();
  updateCartUI();

  if (document.getElementById("ownerDashView") && !document.getElementById("ownerDashView").classList.contains("hidden")) {
    loadOwnerDashboardData();
  }
  if (document.getElementById("custHistoryView") && !document.getElementById("custHistoryView").classList.contains("hidden")) {
    loadCustomerHistory();
  }
}

boot();