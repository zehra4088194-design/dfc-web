import { createServer } from "node:http";
import { storage } from "./storage.mjs";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, extname } from "node:path";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const dir = process.env.DATA_DIR || "data";
mkdirSync(dir, { recursive: true, mode: 0o700 });
const file = dir + "/admin-key";
if (!process.env.ADMIN_KEY && !existsSync(file))
  writeFileSync(file, randomBytes(24).toString("hex"), { mode: 0o600 });
const key = (process.env.ADMIN_KEY || readFileSync(file, "utf8")).trim();
if (key.length < 16) throw Error("Use a longer ADMIN_KEY");
const db = await storage(dir);
const shop = resolve(process.env.SHOP_DIR || "../dfc-mobile/mfc-mobile/dist");
const mime = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".jpg": "image/jpeg",
  ".ttf": "font/ttf",
  ".png": "image/png",
};
const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname,
    method = req.method;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Frame-Options", "DENY");
  function send(body, status = 200) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  }
  const fail = (msg = "Invalid request", code = 400) =>
    send({ error: msg }, code);
  try {
    if (!path.startsWith("/api/")) {
      if (path === "/" && !existsSync(shop + "/index.html")) {
        res.writeHead(302, { Location: "/admin" });
        return res.end();
      }
      const f =
        path === "/admin"
          ? "public/admin.html"
          : /^\/(admin\.(js|css)|[0-9]\.jpg)$/.test(path)
            ? "public" + path
            : shop + (path === "/" ? "/index.html" : path);
      if (!mime[extname(f)] || !existsSync(f)) return fail("Not found", 404);
      const bytes = readFileSync(f);
      res.writeHead(200, { "Content-Type": mime[extname(f)] });
      return res.end(bytes);
    }
    const admin = path.startsWith("/api/admin/");
    if (admin && req.headers.authorization !== "Bearer " + key)
      return fail("Invalid admin key", 401);
    if (!admin) {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      if (method === "OPTIONS") return send({});
    }
    if (method === "GET") {
      if (path === "/api/menu")
        return send((await db.menu()).filter((i) => i.available));
      if (path === "/api/admin/state")
        return send({
          menu: await db.menu(),
          orders: await db.orders(),
        });
    }
    if (
      method !== "POST" ||
      !req.headers["content-type"]?.startsWith("application/json")
    )
      return fail();
    let raw = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 16000) return fail();
    }
    const b = JSON.parse(raw);
    if (!b || typeof b !== "object") return fail();
    if (path === "/api/orders") {
      const { phone, address, mode, items, token } = b;
      if (
        typeof token !== "string" ||
        !/^[-a-z0-9]{15,80}$/i.test(token) ||
        typeof phone !== "string" ||
        !/^(03|\+923)\d{9}$/.test(phone) ||
        !["Pickup", "Delivery"].includes(mode) ||
        typeof address !== "string" ||
        address.length > 300 ||
        (mode === "Delivery" && address.trim().length < 6) ||
        !Array.isArray(items) ||
        !items.length ||
        items.length > 60
      )
        return fail("Check order details");
      const prev = await db.lookup(token);
      if (prev) return send(prev);
      const ip = req.socket.remoteAddress;
      if (hits.get(ip) >= 30)
        return fail("Too many orders. Try again shortly.", 429);
      const menu = await db.menu(),
        lines = [];
      let total = 0;
      for (const line of items) {
        const item = menu.find((i) => i.id === line?.id && i.available);
        if (!item || item.price !== line.price || item.name !== line.name)
          return fail("Menu changed. Review your cart before ordering.", 409);
        if (
          !Number.isInteger(line.qty) ||
          line.qty < 1 ||
          line.qty > 50 ||
          lines.some((i) => i.id === item.id)
        )
          return fail();
        lines.push({
          id: item.id,
          name: item.name,
          price: item.price,
          qty: line.qty,
        });
        total += item.price * line.qty;
      }
      const doc = {
        phone,
        address: mode === "Pickup" ? "" : address,
        mode,
        lines,
        total,
        time: Date.now(),
      };
      const id = await db.place(token, doc);
      hits.set(ip, (hits.get(ip) || 0) + 1);
      return send({ id }, 201);
    }
    if (
      path === "/api/admin/status" &&
      ["New", "Preparing", "Ready", "Completed", "Cancelled"].includes(
        b.status,
      ) &&
      Number.isInteger(b.id)
    ) {
      if (await db.status(b.status, b.id)) return send({ ok: true });
    }
    if (path === "/api/admin/menu") {
      const { id, name, price, image, category, description, available } = b;
      if (
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 40 ||
        !Number.isInteger(price) ||
        price < 1 ||
        price > 100000 ||
        typeof description !== "string" ||
        description.length > 120 ||
        !Number.isInteger(image) ||
        image < 1 ||
        image > 9 ||
        typeof available !== "boolean" ||
        !["Burgers", "Chicken", "Wraps", "Sides", "Pizza", "Deals"].includes(
          category,
        )
      )
        return fail("Check item fields");
      const doc = JSON.stringify({
        name: name.trim(),
        price,
        image,
        category,
        description,
        available,
      });
      if (id == null) await db.create(doc);
      else if (!Number.isInteger(id) || !(await db.update(doc, id)))
        return fail();
      return send({ ok: true });
    }
    fail("Not found", 404);
  } catch (e) {
    if (e instanceof SyntaxError) return fail();
    console.error(e.message);
    fail("Server error", 500);
  }
}).listen(Number(process.env.PORT || 3000), process.env.HOST || "127.0.0.1");
server.on("listening", () => {
  console.log("MFC ready on port", server.address().port);
  process.send?.(server.address().port);
});
