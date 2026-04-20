import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import path from "path";
import { fileURLToPath } from "url";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { z } from "zod";

import { db, initDb, qAll, qGet, qRun } from "./src/db.js";
import { requireAuth } from "./src/auth.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@saffronsmoke.local";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin12345";

app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({ origin: true, credentials: false }));
app.use(express.json({ limit: "200kb" }));
app.use(morgan("dev"));

await initDb();

// Create initial admin if none exists
const adminCount = await qGet(db, "SELECT COUNT(*) as c FROM admins", []);
if (!adminCount || adminCount.c === 0) {
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  await qRun(
    db,
    "INSERT INTO admins (email, passwordHash, createdAt) VALUES (?, ?, ?)",
    [ADMIN_EMAIL.toLowerCase(), passwordHash, new Date().toISOString()],
  );
  console.log("");
  console.log("=== Admin account created ===");
  console.log(`Email: ${ADMIN_EMAIL}`);
  console.log(`Password: ${ADMIN_PASSWORD}`);
  console.log("Set ADMIN_EMAIL / ADMIN_PASSWORD / JWT_SECRET in environment for production.");
  console.log("=============================");
  console.log("");
}

// Serve your frontend (index.html, style.css, script.js) from the same folder
app.use(express.static(__dirname, { extensions: ["html"] }));
app.use("/admin", express.static(path.join(__dirname, "src", "admin")));

// --- AUTH ---
app.post("/api/auth/login", async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload." });

  const { email, password } = parsed.data;
  const admin = await qGet(db, "SELECT id, email, passwordHash FROM admins WHERE email = ?", [email.toLowerCase()]);
  if (!admin) return res.status(401).json({ error: "Invalid email or password." });

  const ok = await bcrypt.compare(password, admin.passwordHash);
  if (!ok) return res.status(401).json({ error: "Invalid email or password." });

  const token = jwt.sign({ sub: String(admin.id), email: admin.email }, JWT_SECRET, { expiresIn: "7d" });
  return res.json({ token, admin: { id: admin.id, email: admin.email } });
});

// --- PUBLIC: MENU ---
app.get("/api/menu", async (_req, res) => {
  const items = await qAll(
    db,
    "SELECT id, name, description, price, category, isVeg, isAvailable, sortOrder FROM menu_items ORDER BY sortOrder ASC, id DESC",
    [],
  );
  res.json({ items });
});

// --- ADMIN: MENU ---
app.post("/api/admin/menu", requireAuth(JWT_SECRET), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2),
    description: z.string().min(0).optional().default(""),
    price: z.number().positive(),
    category: z.enum(["starters", "mains", "desserts", "drinks"]),
    isVeg: z.boolean().optional().default(true),
    isAvailable: z.boolean().optional().default(true),
    sortOrder: z.number().int().optional().default(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload." });

  const d = parsed.data;
  const now = new Date().toISOString();
  const result = await qRun(
    db,
    "INSERT INTO menu_items (name, description, price, category, isVeg, isAvailable, sortOrder, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [d.name, d.description ?? "", d.price, d.category, d.isVeg ? 1 : 0, d.isAvailable ? 1 : 0, d.sortOrder, now, now],
  );
  res.json({ id: result.lastID });
});

app.patch("/api/admin/menu/:id", requireAuth(JWT_SECRET), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "Invalid id." });

  const schema = z.object({
    name: z.string().min(2).optional(),
    description: z.string().optional(),
    price: z.number().positive().optional(),
    category: z.enum(["starters", "mains", "desserts", "drinks"]).optional(),
    isVeg: z.boolean().optional(),
    isAvailable: z.boolean().optional(),
    sortOrder: z.number().int().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload." });

  const d = parsed.data;
  const existing = await qGet(db, "SELECT id FROM menu_items WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "Not found." });

  const fields = [];
  const params = [];
  const map = (key, value) => {
    fields.push(`${key} = ?`);
    params.push(value);
  };

  if (typeof d.name === "string") map("name", d.name);
  if (typeof d.description === "string") map("description", d.description);
  if (typeof d.price === "number") map("price", d.price);
  if (typeof d.category === "string") map("category", d.category);
  if (typeof d.isVeg === "boolean") map("isVeg", d.isVeg ? 1 : 0);
  if (typeof d.isAvailable === "boolean") map("isAvailable", d.isAvailable ? 1 : 0);
  if (typeof d.sortOrder === "number") map("sortOrder", d.sortOrder);

  map("updatedAt", new Date().toISOString());

  await qRun(db, `UPDATE menu_items SET ${fields.join(", ")} WHERE id = ?`, [...params, id]);
  res.json({ ok: true });
});

app.delete("/api/admin/menu/:id", requireAuth(JWT_SECRET), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "Invalid id." });
  await qRun(db, "DELETE FROM menu_items WHERE id = ?", [id]);
  res.json({ ok: true });
});

// --- PUBLIC: RESERVATIONS ---
app.post("/api/reservations", async (req, res) => {
  const schema = z.object({
    name: z.string().min(2),
    phone: z.string().min(7),
    date: z.string().min(8),
    time: z.string().min(4),
    guests: z.string().min(1),
    occasion: z.string().optional().default(""),
    message: z.string().optional().default(""),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload." });

  const d = parsed.data;
  const createdAt = new Date().toISOString();
  const status = "pending";

  const result = await qRun(
    db,
    "INSERT INTO reservations (name, phone, date, time, guests, occasion, message, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [d.name, d.phone, d.date, d.time, d.guests, d.occasion ?? "", d.message ?? "", status, createdAt],
  );

  res.json({ ok: true, id: result.lastID });
});

// --- ADMIN: RESERVATIONS ---
app.get("/api/admin/reservations", requireAuth(JWT_SECRET), async (_req, res) => {
  const items = await qAll(
    db,
    "SELECT id, name, phone, date, time, guests, occasion, message, status, createdAt FROM reservations ORDER BY createdAt DESC",
    [],
  );
  res.json({ items });
});

app.patch("/api/admin/reservations/:id", requireAuth(JWT_SECRET), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "Invalid id." });

  const schema = z.object({
    status: z.enum(["pending", "confirmed", "cancelled", "completed"]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload." });

  await qRun(db, "UPDATE reservations SET status = ? WHERE id = ?", [parsed.data.status, id]);
  res.json({ ok: true });
});

// --- PUBLIC: CONTACT (store inquiries) ---
app.post("/api/contact", async (req, res) => {
  const schema = z.object({
    name: z.string().min(2),
    phoneOrEmail: z.string().min(3),
    message: z.string().min(5),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload." });

  const d = parsed.data;
  const createdAt = new Date().toISOString();
  await qRun(
    db,
    "INSERT INTO contact_messages (name, phoneOrEmail, message, createdAt) VALUES (?, ?, ?, ?)",
    [d.name, d.phoneOrEmail, d.message, createdAt],
  );
  res.json({ ok: true });
});

// --- ADMIN: CONTACT ---
app.get("/api/admin/contact", requireAuth(JWT_SECRET), async (_req, res) => {
  const items = await qAll(
    db,
    "SELECT id, name, phoneOrEmail, message, createdAt FROM contact_messages ORDER BY createdAt DESC",
    [],
  );
  res.json({ items });
});

// --- PUBLIC: ORDERS ---
app.post("/api/orders", async (req, res) => {
  const schema = z.object({
    orderType: z.enum(["pickup", "delivery"]),
    customerName: z.string().min(2),
    customerPhone: z.string().min(7),
    address: z.string().optional().default(""),
    notes: z.string().optional().default(""),
    items: z
      .array(
        z.object({
          menuItemId: z.number().int().positive(),
          qty: z.number().int().positive().max(50),
        }),
      )
      .min(1),
    totals: z
      .object({
        subtotal: z.number().nonnegative(),
        deliveryFee: z.number().nonnegative(),
        total: z.number().nonnegative(),
      })
      .optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload." });
  const d = parsed.data;

  if (d.orderType === "delivery" && (!d.address || d.address.trim().length < 5)) {
    return res.status(400).json({ error: "Delivery address is required." });
  }

  // Recalculate totals server-side using current menu prices (authoritative)
  const menuIds = Array.from(new Set(d.items.map((x) => x.menuItemId)));
  const placeholders = menuIds.map(() => "?").join(", ");
  const menuRows = await qAll(
    db,
    `SELECT id, name, price, isAvailable FROM menu_items WHERE id IN (${placeholders})`,
    menuIds,
  );
  const byId = new Map(menuRows.map((r) => [Number(r.id), r]));

  let subtotal = 0;
  const lineItems = [];
  for (const it of d.items) {
    const row = byId.get(Number(it.menuItemId));
    if (!row) return res.status(400).json({ error: "Some items are invalid." });
    if (!row.isAvailable) return res.status(400).json({ error: `Item unavailable: ${row.name}` });
    const price = Number(row.price) || 0;
    const qty = Number(it.qty) || 0;
    const lineTotal = price * qty;
    subtotal += lineTotal;
    lineItems.push({
      menuItemId: Number(row.id),
      nameSnapshot: row.name,
      priceSnapshot: price,
      qty,
      lineTotal,
    });
  }

  const deliveryFee = d.orderType === "delivery" ? (subtotal >= 499 ? 0 : 39) : 0;
  const total = subtotal + deliveryFee;

  const createdAt = new Date().toISOString();
  const status = "placed";

  const order = await qRun(
    db,
    `INSERT INTO orders (orderType, customerName, customerPhone, address, notes, subtotal, deliveryFee, total, status, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      d.orderType,
      d.customerName,
      d.customerPhone,
      d.address ?? "",
      d.notes ?? "",
      subtotal,
      deliveryFee,
      total,
      status,
      createdAt,
    ],
  );

  for (const li of lineItems) {
    // eslint-disable-next-line no-await-in-loop
    await qRun(
      db,
      `INSERT INTO order_items (orderId, menuItemId, nameSnapshot, priceSnapshot, qty, lineTotal)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [order.lastID, li.menuItemId, li.nameSnapshot, li.priceSnapshot, li.qty, li.lineTotal],
    );
  }

  return res.json({ ok: true, id: order.lastID, totals: { subtotal, deliveryFee, total } });
});

// --- PUBLIC: TRACK ORDER (Order ID + Phone) ---
app.get("/api/orders/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "Invalid id." });

  const schema = z.object({
    phone: z.string().min(3),
  });
  const parsed = schema.safeParse({ phone: String(req.query.phone || "") });
  if (!parsed.success) return res.status(400).json({ error: "Phone is required." });

  const normalizePhone = (v) => String(v || "").replace(/[^\d]/g, "");
  const phoneQ = normalizePhone(parsed.data.phone);

  const order = await qGet(
    db,
    `SELECT id, orderType, customerName, customerPhone, subtotal, deliveryFee, total, status, createdAt
     FROM orders WHERE id = ?`,
    [id],
  );
  if (!order) return res.status(404).json({ error: "Order not found." });

  const phoneDb = normalizePhone(order.customerPhone);
  if (!phoneDb || !phoneQ || phoneDb !== phoneQ) {
    return res.status(403).json({ error: "Phone does not match this order." });
  }

  const items = await qAll(
    db,
    `SELECT nameSnapshot, priceSnapshot, qty, lineTotal
     FROM order_items WHERE orderId = ? ORDER BY id ASC`,
    [id],
  );

  // Don't expose full phone; return last 4 digits for reassurance
  const last4 = phoneDb.slice(-4);

  return res.json({
    order: {
      id: order.id,
      orderType: order.orderType,
      customerName: order.customerName,
      phoneLast4: last4,
      subtotal: order.subtotal,
      deliveryFee: order.deliveryFee,
      total: order.total,
      status: order.status,
      createdAt: order.createdAt,
      items,
    },
  });
});

// --- ADMIN: ORDERS ---
app.get("/api/admin/orders", requireAuth(JWT_SECRET), async (_req, res) => {
  const orders = await qAll(
    db,
    `SELECT id, orderType, customerName, customerPhone, address, notes, subtotal, deliveryFee, total, status, createdAt
     FROM orders ORDER BY createdAt DESC`,
    [],
  );

  // Keep it simple: include items per order (N+1 is fine for small admin panel)
  for (const o of orders) {
    // eslint-disable-next-line no-await-in-loop
    const items = await qAll(
      db,
      `SELECT menuItemId, nameSnapshot, priceSnapshot, qty, lineTotal
       FROM order_items WHERE orderId = ? ORDER BY id ASC`,
      [o.id],
    );
    o.items = items;
  }

  res.json({ items: orders });
});

app.patch("/api/admin/orders/:id", requireAuth(JWT_SECRET), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "Invalid id." });

  const schema = z.object({
    status: z.enum(["placed", "confirmed", "preparing", "out_for_delivery", "completed", "cancelled"]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload." });

  await qRun(db, "UPDATE orders SET status = ? WHERE id = ?", [parsed.data.status, id]);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Admin panel: http://localhost:${PORT}/admin/`);
});

