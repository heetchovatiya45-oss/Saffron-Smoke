(() => {
  const qs = (sel, root = document) => root.querySelector(sel);
  const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const CART_KEY = "restaurant_cart_v1";

  async function apiFetch(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (!headers.has("Content-Type") && options.body) headers.set("Content-Type", "application/json");
    const res = await fetch(path, { ...options, headers });
    const contentType = res.headers.get("content-type") || "";
    const isJson = contentType.includes("application/json");
    const data = isJson ? await res.json().catch(() => ({})) : await res.text().catch(() => "");
    if (!res.ok) {
      const msg = typeof data === "object" && data && data.error ? data.error : "Request failed.";
      throw new Error(msg);
    }
    return data;
  }

  function escapeHtml(s) {
    return String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  const navToggle = qs(".nav__toggle");
  const navMenu = qs("#navMenu");
  const navLinks = qsa(".nav__link", navMenu);
  const toTop = qs("#toTop");
  const year = qs("#year");

  // Cart UI
  const cartOpenBtn = qs("#cartOpenBtn");
  const cartOpenBtn2 = qs("#cartOpenBtn2");
  const cartCloseBtn = qs("#cartCloseBtn");
  const cartOverlay = qs("#cartOverlay");
  const cartDrawer = qs("#cartDrawer");
  const cartCount = qs("#cartCount");
  const cartItemsEl = qs("#cartItems");
  const cartEmpty = qs("#cartEmpty");
  const cartSubtitle = qs("#cartSubtitle");
  const cartSubtotalEl = qs("#cartSubtotal");
  const cartDeliveryFeeEl = qs("#cartDeliveryFee");
  const cartTotalEl = qs("#cartTotal");
  const cartSummary = qs("#cartSummary");
  const cartGoMenuBtn = qs("#cartGoMenuBtn");

  const orderForm = qs("#orderForm");
  const orderToast = qs("#orderToast");
  const addressField = qs("#addressField");
  const placeOrderBtn = qs("#placeOrderBtn");
  const trackOrderForm = qs("#trackOrderForm");
  const trackToast = qs("#trackToast");
  const trackResult = qs("#trackResult");
  const trackOrderIdEl = qs("#trackOrderId");
  const trackMeta = qs("#trackMeta");
  const trackPill = qs("#trackPill");
  const trackHint = qs("#trackHint");
  const trackBtn = qs("#trackBtn");

  if (year) year.textContent = String(new Date().getFullYear());

  function setNavOpen(isOpen) {
    if (!navToggle || !navMenu) return;
    navToggle.setAttribute("aria-expanded", String(isOpen));
    navMenu.classList.toggle("is-open", isOpen);
    document.body.style.overflow = isOpen ? "hidden" : "";
  }

  if (navToggle && navMenu) {
    navToggle.addEventListener("click", () => {
      const isOpen = navToggle.getAttribute("aria-expanded") === "true";
      setNavOpen(!isOpen);
    });

    navLinks.forEach((a) => {
      a.addEventListener("click", () => setNavOpen(false));
    });

    document.addEventListener("click", (e) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (!navMenu.classList.contains("is-open")) return;
      if (navMenu.contains(target) || navToggle.contains(target)) return;
      setNavOpen(false);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") setNavOpen(false);
    });
  }

  // Smooth scroll with header offset
  function getHeaderOffset() {
    const header = qs(".header");
    return header ? header.getBoundingClientRect().height + 10 : 70;
  }

  qsa('a[href^="#"]').forEach((a) => {
    a.addEventListener("click", (e) => {
      const href = a.getAttribute("href");
      if (!href || href === "#") return;
      const id = href.slice(1);
      const target = document.getElementById(id);
      if (!target) return;
      e.preventDefault();
      const y = window.scrollY + target.getBoundingClientRect().top - getHeaderOffset();
      window.scrollTo({ top: y, behavior: "smooth" });
    });
  });

  // Back to top visibility
  function updateToTop() {
    if (!toTop) return;
    toTop.classList.toggle("is-visible", window.scrollY > 500);
  }
  updateToTop();
  window.addEventListener("scroll", updateToTop, { passive: true });
  if (toTop) {
    toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  }

  // Menu filtering
  const menuGrid = qs("#menuGrid");
  const filters = qsa(".filter");

  let menuCache = [];
  let cart = loadCart();

  function loadCart() {
    try {
      const raw = localStorage.getItem(CART_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (!parsed || typeof parsed !== "object") return { items: {} };
      if (!parsed.items || typeof parsed.items !== "object") return { items: {} };
      return { items: parsed.items };
    } catch {
      return { items: {} };
    }
  }

  function saveCart() {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  }

  function cartItemCount() {
    return Object.values(cart.items).reduce((sum, v) => sum + (Number(v) || 0), 0);
  }

  function money(n) {
    const x = Number(n) || 0;
    return `₹ ${Math.round(x)}`;
  }

  function setCartOpen(isOpen) {
    if (!cartDrawer || !cartOverlay) return;
    cartDrawer.classList.toggle("is-open", isOpen);
    cartDrawer.setAttribute("aria-hidden", String(!isOpen));
    cartOverlay.hidden = !isOpen;
    document.body.style.overflow = isOpen ? "hidden" : "";
  }

  function showOrderToast(message) {
    if (!orderToast) return;
    orderToast.textContent = message;
    orderToast.classList.add("is-visible");
    window.setTimeout(() => orderToast.classList.remove("is-visible"), 4200);
  }

  function findMenuItem(id) {
    return menuCache.find((m) => Number(m.id) === Number(id)) || null;
  }

  function calcSubtotal() {
    let total = 0;
    for (const [id, qty] of Object.entries(cart.items)) {
      const item = findMenuItem(id);
      if (!item) continue;
      if (!item.isAvailable) continue;
      total += (Number(item.price) || 0) * (Number(qty) || 0);
    }
    return total;
  }

  function calcDeliveryFee(orderType, subtotal) {
    if (orderType !== "delivery") return 0;
    if (subtotal === 0) return 0;
    // simple flat fee (customize as needed)
    return subtotal >= 499 ? 0 : 39;
  }

  function currentOrderType() {
    const v = orderForm ? new FormData(orderForm).get("orderType") : "pickup";
    return v === "delivery" ? "delivery" : "pickup";
  }

  function renderCart() {
    if (!cartCount) return;
    const count = cartItemCount();
    cartCount.textContent = String(count);
    if (cartSubtitle) cartSubtitle.textContent = `${count} item${count === 1 ? "" : "s"}`;

    if (!cartItemsEl || !cartEmpty || !cartSummary) return;
    const ids = Object.keys(cart.items);
    const hasAny = ids.some((id) => (Number(cart.items[id]) || 0) > 0);

    cartEmpty.style.display = hasAny ? "none" : "";
    cartItemsEl.style.display = hasAny ? "" : "none";
    cartSummary.style.display = hasAny ? "" : "none";
    if (orderForm) orderForm.style.display = hasAny ? "" : "none";

    if (!hasAny) {
      cartItemsEl.innerHTML = "";
      if (cartSubtotalEl) cartSubtotalEl.textContent = money(0);
      if (cartDeliveryFeeEl) cartDeliveryFeeEl.textContent = money(0);
      if (cartTotalEl) cartTotalEl.textContent = money(0);
      return;
    }

    const rows = [];
    for (const [id, qtyRaw] of Object.entries(cart.items)) {
      const qty = Number(qtyRaw) || 0;
      if (qty <= 0) continue;
      const item = findMenuItem(id);
      if (!item) continue;

      const disabled = !item.isAvailable;
      const line = (Number(item.price) || 0) * qty;
      rows.push(`
        <div class="cartItem" data-id="${String(item.id)}">
          <div class="cartItem__top">
            <div>
              <div class="cartItem__name">${escapeHtml(item.name)}</div>
              <div class="muted" style="font-size:12px; margin-top:4px">
                ${escapeHtml(item.category)}${disabled ? " • Unavailable" : ""}
              </div>
            </div>
            <div class="cartItem__price">${money(line)}</div>
          </div>
          <div class="cartItem__meta">
            <div class="qtyPill" aria-label="Quantity controls">
              <button class="miniBtn" type="button" data-cart-action="dec" ${disabled ? "disabled" : ""}>−</button>
              <span>${qty}</span>
              <button class="miniBtn" type="button" data-cart-action="inc" ${disabled ? "disabled" : ""}>+</button>
            </div>
            <button class="miniBtn miniBtn--danger" type="button" data-cart-action="remove">Remove</button>
          </div>
        </div>
      `);
    }
    cartItemsEl.innerHTML = rows.join("");

    const subtotal = calcSubtotal();
    const type = currentOrderType();
    const fee = calcDeliveryFee(type, subtotal);
    const total = subtotal + fee;

    if (cartSubtotalEl) cartSubtotalEl.textContent = money(subtotal);
    if (cartDeliveryFeeEl) cartDeliveryFeeEl.textContent = money(fee);
    if (cartTotalEl) cartTotalEl.textContent = money(total);

    // Address required only for delivery
    const isDelivery = type === "delivery";
    if (addressField) addressField.style.display = isDelivery ? "" : "none";
    const addressInput = orderForm ? qs('textarea[name="address"]', orderForm) : null;
    if (addressInput instanceof HTMLTextAreaElement) {
      if (isDelivery) addressInput.setAttribute("required", "required");
      else addressInput.removeAttribute("required");
    }
  }

  function renderMenu(items) {
    if (!menuGrid) return;
    const html = items
      .map((m) => {
        const tags = [];
        if (m.isVeg) tags.push(`<span class="tag tag--veg">Veg</span>`);
        else tags.push(`<span class="tag tag--nonveg">Non‑Veg</span>`);
        if (!m.isAvailable) tags.push(`<span class="tag">Sold Out</span>`);

        const addDisabled = !m.isAvailable;
        const qty = Number(cart.items[m.id]) || 0;

        return `
          <article class="menuItem" data-category="${String(m.category || "")}">
            <div class="menuItem__top">
              <h3 class="menuItem__name">${escapeHtml(m.name)}</h3>
              <div class="menuItem__price">₹ ${escapeHtml(m.price)}</div>
            </div>
            <p class="menuItem__desc">${escapeHtml(m.description || "")}</p>
            <div class="menuItem__tags">${tags.join("")}</div>
            <div class="menuItem__actions">
              <button class="miniBtn miniBtn--primary" type="button" data-add-to-cart="${escapeHtml(m.id)}" ${addDisabled ? "disabled" : ""}>
                Add
              </button>
              <span class="qtyPill" aria-label="In cart quantity">In cart: <strong>${qty}</strong></span>
            </div>
          </article>
        `;
      })
      .join("");
    menuGrid.innerHTML = html;
  }

  function applyFilter(category) {
    if (!menuGrid) return;
    const items = qsa(".menuItem", menuGrid);
    items.forEach((item) => {
      const cat = item.getAttribute("data-category") || "";
      const show = category === "all" || cat === category;
      item.style.display = show ? "" : "none";
    });
  }

  if (filters.length) {
    filters.forEach((btn) => {
      btn.addEventListener("click", () => {
        const category = btn.getAttribute("data-filter") || "all";
        filters.forEach((b) => {
          b.classList.toggle("is-active", b === btn);
          b.setAttribute("aria-selected", String(b === btn));
        });
        applyFilter(category);
      });
    });
  }

  // Try to load menu from backend (if server is running)
  (async () => {
    try {
      const data = await apiFetch("/api/menu");
      if (data && Array.isArray(data.items)) {
        menuCache = data.items.map((x) => ({
          ...x,
          isVeg: Boolean(x.isVeg),
          isAvailable: Boolean(x.isAvailable),
        }));
        renderMenu(menuCache);
        const active = qs(".filter.is-active");
        applyFilter(active?.getAttribute("data-filter") || "all");
        renderCart();
      }
    } catch {
      // Backend not running; keep static HTML menu
    }
  })();

  // Reservation form validation + toast
  const form = qs("#reservationForm");
  const toast = qs("#toast");

  function showError(field, msg) {
    field.classList.add("is-invalid");
    const errorEl = qs(".field__error", field);
    if (errorEl) errorEl.textContent = msg;
  }

  function clearError(field) {
    field.classList.remove("is-invalid");
    const errorEl = qs(".field__error", field);
    if (errorEl) errorEl.textContent = "";
  }

  function isValidPhone(value) {
    const v = value.trim();
    // Accept +country or plain digits; keep it simple
    const digits = v.replace(/[^\d]/g, "");
    return digits.length >= 10 && digits.length <= 15;
  }

  function parseLocalDateTime(dateStr, timeStr) {
    // date: YYYY-MM-DD, time: HH:MM
    if (!dateStr || !timeStr) return null;
    const [y, m, d] = dateStr.split("-").map(Number);
    const [hh, mm] = timeStr.split(":").map(Number);
    if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) return null;
    return new Date(y, m - 1, d, hh, mm, 0, 0);
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.setTimeout(() => toast.classList.remove("is-visible"), 4200);
  }

  if (form) {
    const fields = qsa(".field", form);

    fields.forEach((field) => {
      const input = qs(".field__input", field);
      if (!input) return;
      input.addEventListener("input", () => clearError(field));
      input.addEventListener("blur", () => {
        if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement || input instanceof HTMLSelectElement) {
          if (input.hasAttribute("required") && !String(input.value || "").trim()) {
            showError(field, "This field is required.");
          }
        }
      });
    });

    const dateInput = qs('input[name="date"]', form);
    if (dateInput instanceof HTMLInputElement) {
      const today = new Date();
      const yyyy = today.getFullYear();
      const mm = String(today.getMonth() + 1).padStart(2, "0");
      const dd = String(today.getDate()).padStart(2, "0");
      dateInput.min = `${yyyy}-${mm}-${dd}`;
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();

      const name = qs('input[name="name"]', form);
      const phone = qs('input[name="phone"]', form);
      const date = qs('input[name="date"]', form);
      const time = qs('input[name="time"]', form);
      const guests = qs('select[name="guests"]', form);

      let ok = true;

      const nameField = name?.closest(".field");
      const phoneField = phone?.closest(".field");
      const dateField = date?.closest(".field");
      const timeField = time?.closest(".field");
      const guestsField = guests?.closest(".field");

      [nameField, phoneField, dateField, timeField, guestsField].forEach((f) => f && clearError(f));

      const nameVal = name instanceof HTMLInputElement ? name.value.trim() : "";
      const phoneVal = phone instanceof HTMLInputElement ? phone.value.trim() : "";
      const dateVal = date instanceof HTMLInputElement ? date.value : "";
      const timeVal = time instanceof HTMLInputElement ? time.value : "";
      const guestsVal = guests instanceof HTMLSelectElement ? guests.value : "";

      if (!nameVal) {
        ok = false;
        if (nameField) showError(nameField, "Please enter your name.");
      }

      if (!phoneVal) {
        ok = false;
        if (phoneField) showError(phoneField, "Please enter your phone number.");
      } else if (!isValidPhone(phoneVal)) {
        ok = false;
        if (phoneField) showError(phoneField, "Please enter a valid phone number.");
      }

      if (!dateVal) {
        ok = false;
        if (dateField) showError(dateField, "Please select a date.");
      }

      if (!timeVal) {
        ok = false;
        if (timeField) showError(timeField, "Please select a time.");
      }

      if (!guestsVal) {
        ok = false;
        if (guestsField) showError(guestsField, "Please choose number of guests.");
      }

      const dt = parseLocalDateTime(dateVal, timeVal);
      if (ok && dt) {
        const now = new Date();
        if (dt.getTime() < now.getTime() + 10 * 60 * 1000) {
          ok = false;
          if (timeField) showError(timeField, "Please choose a time at least 10 minutes from now.");
        }
      }

      if (!ok) {
        showToast("Please fix the highlighted fields.");
        const firstInvalid = qs(".field.is-invalid .field__input", form);
        if (firstInvalid instanceof HTMLElement) firstInvalid.focus();
        return;
      }

      (async () => {
        try {
          await apiFetch("/api/reservations", {
            method: "POST",
            body: JSON.stringify({
              name: nameVal,
              phone: phoneVal,
              date: dateVal,
              time: timeVal,
              guests: guestsVal,
              occasion: (qs('input[name="occasion"]', form)?.value || "").trim(),
              message: (qs('textarea[name="message"]', form)?.value || "").trim(),
            }),
          });
          form.reset();
          showToast("Reservation received! We’ll contact you shortly to confirm.");
        } catch (err) {
          showToast(err?.message || "Could not submit reservation. Please try again.");
        }
      })();
    });
  }

  // Contact form -> backend
  const contactForm = qs("#contactForm");
  const contactToast = qs("#contactToast");

  function showContactToast(message) {
    if (!contactToast) return;
    contactToast.textContent = message;
    contactToast.classList.add("is-visible");
    window.setTimeout(() => contactToast.classList.remove("is-visible"), 4200);
  }

  if (contactForm) {
    const fields = qsa(".field", contactForm);
    fields.forEach((field) => {
      const input = qs(".field__input", field);
      if (!input) return;
      input.addEventListener("input", () => clearError(field));
    });

    contactForm.addEventListener("submit", async (e) => {
      e.preventDefault();

      const name = qs('input[name="name"]', contactForm);
      const phoneOrEmail = qs('input[name="phoneOrEmail"]', contactForm);
      const message = qs('textarea[name="message"]', contactForm);

      const nameField = name?.closest(".field");
      const poeField = phoneOrEmail?.closest(".field");
      const msgField = message?.closest(".field");

      [nameField, poeField, msgField].forEach((f) => f && clearError(f));

      const nameVal = name instanceof HTMLInputElement ? name.value.trim() : "";
      const poeVal = phoneOrEmail instanceof HTMLInputElement ? phoneOrEmail.value.trim() : "";
      const msgVal = message instanceof HTMLTextAreaElement ? message.value.trim() : "";

      let ok = true;
      if (!nameVal) {
        ok = false;
        if (nameField) showError(nameField, "Please enter your name.");
      }
      if (!poeVal) {
        ok = false;
        if (poeField) showError(poeField, "Please enter phone or email.");
      }
      if (!msgVal || msgVal.length < 5) {
        ok = false;
        if (msgField) showError(msgField, "Please type a message (min 5 characters).");
      }

      if (!ok) {
        showContactToast("Please fix the highlighted fields.");
        return;
      }

      try {
        await apiFetch("/api/contact", {
          method: "POST",
          body: JSON.stringify({ name: nameVal, phoneOrEmail: poeVal, message: msgVal }),
        });
        contactForm.reset();
        showContactToast("Message sent! We’ll get back to you soon.");
      } catch (err) {
        showContactToast(err?.message || "Could not send message. Please try again.");
      }
    });
  }

  // Cart event wiring
  cartOpenBtn?.addEventListener("click", () => {
    renderCart();
    setCartOpen(true);
  });
  cartOpenBtn2?.addEventListener("click", () => {
    renderCart();
    setCartOpen(true);
  });
  cartCloseBtn?.addEventListener("click", () => setCartOpen(false));
  cartOverlay?.addEventListener("click", () => setCartOpen(false));
  cartGoMenuBtn?.addEventListener("click", () => setCartOpen(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") setCartOpen(false);
  });

  menuGrid?.addEventListener("click", (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    const id = target.getAttribute("data-add-to-cart");
    if (!id) return;
    const item = findMenuItem(id);
    if (!item || !item.isAvailable) return;
    cart.items[id] = (Number(cart.items[id]) || 0) + 1;
    saveCart();
    if (menuCache.length) renderMenu(menuCache);
    renderCart();
    setCartOpen(true);
  });

  cartItemsEl?.addEventListener("click", (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    const action = target.getAttribute("data-cart-action");
    if (!action) return;
    const card = target.closest(".cartItem");
    const id = card?.getAttribute("data-id");
    if (!id) return;

    if (action === "inc") cart.items[id] = (Number(cart.items[id]) || 0) + 1;
    if (action === "dec") cart.items[id] = Math.max(0, (Number(cart.items[id]) || 0) - 1);
    if (action === "remove") cart.items[id] = 0;

    // cleanup zero qty
    if ((Number(cart.items[id]) || 0) <= 0) delete cart.items[id];
    saveCart();
    renderCart();
    if (menuCache.length) renderMenu(menuCache);
  });

  orderForm?.addEventListener("change", (e) => {
    const t = e.target;
    if (!(t instanceof HTMLElement)) return;
    if (t.getAttribute("name") === "orderType" || t.closest(".segmented")) {
      renderCart();
    }
  });

  orderForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!orderForm) return;

    const subtotal = calcSubtotal();
    if (subtotal <= 0) {
      showOrderToast("Your cart is empty.");
      return;
    }

    const fd = new FormData(orderForm);
    const orderType = String(fd.get("orderType") || "pickup");
    const name = String(fd.get("name") || "").trim();
    const phone = String(fd.get("phone") || "").trim();
    const address = String(fd.get("address") || "").trim();
    const notes = String(fd.get("notes") || "").trim();

    // basic validation
    if (!name) return showOrderToast("Please enter your name.");
    if (!phone) return showOrderToast("Please enter your phone.");
    if (orderType === "delivery" && !address) return showOrderToast("Please enter delivery address.");

    const items = Object.entries(cart.items)
      .map(([id, qtyRaw]) => {
        const item = findMenuItem(id);
        const qty = Number(qtyRaw) || 0;
        return item && qty > 0 ? { menuItemId: Number(item.id), qty } : null;
      })
      .filter(Boolean);

    if (!items.length) {
      showOrderToast("Your cart is empty.");
      return;
    }

    const fee = calcDeliveryFee(orderType === "delivery" ? "delivery" : "pickup", subtotal);
    const total = subtotal + fee;

    if (placeOrderBtn) placeOrderBtn.disabled = true;
    try {
      const resp = await apiFetch("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          orderType,
          customerName: name,
          customerPhone: phone,
          address: orderType === "delivery" ? address : "",
          notes,
          items,
          totals: { subtotal, deliveryFee: fee, total },
        }),
      });
      cart = { items: {} };
      saveCart();
      orderForm.reset();
      renderCart();
      if (menuCache.length) renderMenu(menuCache);
      const id = resp?.id ? Number(resp.id) : null;
      if (id && trackOrderForm) {
        const idInput = qs('input[name="orderId"]', trackOrderForm);
        const phoneInput = qs('input[name="phone"]', trackOrderForm);
        if (idInput instanceof HTMLInputElement) idInput.value = String(id);
        if (phoneInput instanceof HTMLInputElement) phoneInput.value = phone;
      }
      showOrderToast(id ? `Order placed! Your Order ID is #${id}.` : "Order placed! We’ll contact you shortly to confirm.");
    } catch (err) {
      showOrderToast(err?.message || "Could not place order. Please try again.");
    } finally {
      if (placeOrderBtn) placeOrderBtn.disabled = false;
    }
  });

  // Track Order (polling)
  let trackTimer = null;
  let lastTrackKey = "";

  function normalizePhone(v) {
    return String(v || "").replace(/[^\d]/g, "");
  }

  function showTrackToast(message) {
    if (!trackToast) return;
    trackToast.textContent = message;
    trackToast.classList.add("is-visible");
    window.setTimeout(() => trackToast.classList.remove("is-visible"), 4200);
  }

  function stopTracking() {
    if (trackTimer) window.clearInterval(trackTimer);
    trackTimer = null;
  }

  function setSteps(status) {
    const steps = qsa(".step", trackResult || document);
    const order = ["placed", "confirmed", "preparing", "completed"];
    const idx = Math.max(0, order.indexOf(status));
    steps.forEach((s) => s.classList.remove("is-active"));
    if (status === "cancelled") return;
    order.forEach((name, i) => {
      if (i <= idx) {
        const el = (trackResult || document).querySelector(`.step[data-step="${name}"]`);
        if (el) el.classList.add("is-active");
      }
    });
  }

  function statusLabel(orderType, status) {
    if (status === "placed") return "Placed";
    if (status === "confirmed") return "Confirmed";
    if (status === "preparing") return "Preparing";
    if (status === "out_for_delivery") return "Out for delivery";
    if (status === "cancelled") return "Cancelled";
    if (status === "completed") return orderType === "pickup" ? "Ready for pickup" : "Delivered / Completed";
    return String(status || "—");
  }

  function statusHint(orderType, status) {
    if (status === "placed") return "We received your order. Waiting for confirmation.";
    if (status === "confirmed") return "Your order is confirmed. We’ll start preparing shortly.";
    if (status === "preparing") return "Your order is being prepared.";
    if (status === "out_for_delivery") return "Rider is on the way. Please keep your phone reachable.";
    if (status === "completed") return orderType === "pickup" ? "Your order is ready. Please collect from the counter." : "Order completed. Thank you!";
    if (status === "cancelled") return "This order was cancelled. Please contact us if needed.";
    return "—";
  }

  async function fetchOrderStatus(orderId, phoneDigits) {
    const data = await apiFetch(`/api/orders/${encodeURIComponent(orderId)}?phone=${encodeURIComponent(phoneDigits)}`);
    return data?.order || null;
  }

  async function renderTracked(order) {
    if (!trackResult || !trackOrderIdEl || !trackMeta || !trackPill || !trackHint) return;
    trackResult.hidden = false;
    trackOrderIdEl.textContent = `#${order.id}`;
    trackMeta.textContent = `${order.orderType.toUpperCase()} • Phone ****${order.phoneLast4} • ${new Date(order.createdAt).toLocaleString()}`;
    trackPill.textContent = statusLabel(order.orderType, order.status);
    trackHint.textContent = statusHint(order.orderType, order.status);
    setSteps(order.status);
  }

  async function startTracking(orderId, phone) {
    const phoneDigits = normalizePhone(phone);
    const key = `${orderId}:${phoneDigits}`;
    lastTrackKey = key;

    stopTracking();

    const run = async () => {
      try {
        const order = await fetchOrderStatus(orderId, phoneDigits);
        if (!order) return;
        await renderTracked(order);
        const terminal = ["completed", "cancelled"].includes(order.status);
        if (terminal) stopTracking();
      } catch (err) {
        stopTracking();
        showTrackToast(err?.message || "Could not track order.");
      }
    };

    await run();
    trackTimer = window.setInterval(run, 7000);
  }

  trackOrderForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!trackOrderForm) return;

    const fd = new FormData(trackOrderForm);
    const orderId = String(fd.get("orderId") || "").trim();
    const phone = String(fd.get("phone") || "").trim();

    if (!orderId) return showTrackToast("Please enter Order ID.");
    if (!phone) return showTrackToast("Please enter phone number.");

    const key = `${orderId}:${normalizePhone(phone)}`;
    if (key !== lastTrackKey) {
      if (trackResult) trackResult.hidden = true;
    }

    if (trackBtn) trackBtn.disabled = true;
    try {
      await startTracking(orderId, phone);
    } finally {
      if (trackBtn) trackBtn.disabled = false;
    }
  });

  // Initial cart count before menu loads
  renderCart();
})();

