import test from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test(
  "Kitchen access, order validation, retries, persistence and availability",
  { timeout: 15000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "mfc-")),
      key = randomUUID();
    let child, port;
    async function start() {
      child = fork("./server.mjs", [], {
        env: {
          ...process.env,
          NODE_ENV: "test",
          DATABASE_URL: process.env.TEST_DATABASE_URL || "",
          HOST: "127.0.0.1",
          PORT: "0",
          DATA_DIR: dir,
          ADMIN_KEY: key,
        },
      });
      [port] = await once(child, "message");
    }
    async function stop() {
      child.kill();
      await once(child, "exit");
    }
    t.after(async () => {
      await stop();
      rmSync(dir, { recursive: true, force: true });
    });
    await start();
    async function api(path, body, admin = false, status = 200) {
      const res = await fetch("http://127.0.0.1:" + port + "/api/" + path, {
        headers: {
          "Content-Type": "application/json",
          Authorization: admin ? "Bearer " + key : "",
        },
        method: body ? "POST" : "GET",
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(res.status, status);
      return res.json();
    }
    await api("admin/state", null, false, 401);
    const [burger] = await api("menu");
    const order = {
      phone: "03000000000",
      address: "",
      mode: "Pickup",
      token: randomUUID(),
      items: [{ ...burger, qty: 2, price: 1 }],
    };
    await api("orders", order, false, 409);
    order.items[0].price = burger.price;
    const first = await api("orders", order, false, 201);
    assert.deepEqual(await api("orders", order), first);
    await api("admin/status", { ...first, status: "Preparing" }, true);
    await api("admin/menu", { ...burger, available: false }, true);
    await stop();
    await start();
    const { orders } = await api("admin/state", null, true);
    assert.equal(orders.length, 1);
    assert.equal(orders[0].status, "Preparing");
    assert.equal(orders[0].total, 2 * burger.price);
    assert(!(await api("menu")).some((i) => i.id === burger.id));
    await api("orders", { ...order, token: randomUUID() }, false, 409);
    await api(
      "admin/menu",
      { ...burger, id: null, name: "Extra", price: 99 },
      true,
    );
    assert(
      (await api("menu")).some((i) => i.name === "Extra" && i.price === 99),
    );
  },
);
