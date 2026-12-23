const $ = (id) => document.getElementById(id);
const escapeText = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const dialog = document.querySelector("dialog"),
  fields = $("edit").elements;
let key = "",
  state,
  tab = "orders",
  editing,
  version = 0;
const statuses = ["New", "Preparing", "Ready", "Completed", "Cancelled"];
async function api(route, body) {
  const r = await fetch("/api/admin/" + route, {
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    method: body ? "POST" : "GET",
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
}
function render() {
  const isMenu = tab === "menu";
  $("orders").className = isMenu ? "" : "active";
  $("menu").className = isMenu ? "active" : "";
  $("heading").textContent = isMenu ? "Menu & prices" : "Live orders";
  $("add").hidden = !isMenu;
  const { menu, orders } = state;
  $("stats").innerHTML = isMenu
    ? ""
    : statuses
        .slice(0, 3)
        .map(
          (s) =>
            "<aside>" +
            s +
            "<b>" +
            orders.filter((o) => o.status === s).length +
            "</b></aside>",
        )
        .join("");
  $("cards").innerHTML = isMenu
    ? menu
        .map(
          (i) =>
            `<article><img alt="" src="/${i.image}.jpg"><div><small>${i.available ? i.category : "Hidden"}</small><h3>${escapeText(i.name)}</h3><strong>Rs. ${i.price}</strong></div><button data-id="${i.id}">Edit</button></article>`,
        )
        .join("")
    : orders
        .map(
          (o) =>
            `<div class=ticket><div class=row><strong>#${o.id} · ${o.mode}</strong><small>${new Date(o.time).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })}</small></div><h3>${o.phone}</h3><p>${escapeText(o.address) || "Collect at counter"}</p>${o.lines.map((l) => `<div class=row><span>${l.qty} × ${escapeText(l.name)}</span><b>Rs. ${l.price * l.qty}</b></div>`).join("")}<div class=row><h3>Rs. ${o.total}</h3><select aria-label="Order status" data-id="${o.id}">${statuses.map((s) => "<option " + (s === o.status ? "selected" : "") + ">" + s + "</option>").join("")}</select></div></div>`,
        )
        .join("") || "<article>Waiting for the first order…</article>";
}
async function sync(force = false) {
  const n = ++version;
  try {
    const next = await api("state");
    if (n !== version) return;
    $("live").textContent = "● Live";
    $("panel").hidden = $("logout").hidden = false;
    $("login").hidden = true;
    if (force || JSON.stringify(state) !== JSON.stringify(next)) {
      state = next;
      render();
    }
  } catch (e) {
    if (n === version)
      $("live").textContent = state ? "Offline • retrying" : e.message;
  }
}
$("login").onsubmit = (e) => {
  e.preventDefault();
  key = $("secret").value.trim();
  $("secret").value = "";
  sync();
};
$("logout").onclick = () => location.reload();
setInterval(() => {
  if (state) sync();
}, 2500);
for (const t of ["menu", "orders"])
  $(t).onclick = () => {
    tab = t;
    render();
  };
function edit(item = {}) {
  editing = item.id;
  fields.title.value = item.name || "";
  fields.price.value = item.price || "";
  fields.description.value = item.description || "";
  fields.available.checked = item.available ?? true;
  fields.category.replaceChildren(
    ...["Burgers", "Chicken", "Wraps", "Sides", "Pizza", "Deals"].map(
      (c) => new Option(c, c, false, c === item.category),
    ),
  );
  fields.image.replaceChildren(
    ...[
      "Crunch Combo",
      "Family Bucket",
      "Zinger",
      "Wings",
      "Wrap",
      "Fries",
      "Double Smash",
      "Pizza",
      "Dil Wala Burger",
    ].map((c, i) => new Option(c, i + 1, false, item.image === i + 1)),
  );
  dialog.showModal();
}
$("add").onclick = () => edit();
$("cancel").onclick = () => dialog.close();
$("cards").onclick = ({ target: t }) => {
  if (t.tagName === "BUTTON")
    edit(state.menu.find((i) => i.id === Number(t.dataset.id)));
};
$("cards").onchange = async ({ target: t }) => {
  try {
    await api("status", { id: Number(t.dataset.id), status: t.value });
  } catch (e) {
    alert(e.message);
  }
  sync(true);
};
$("edit").onsubmit = async (e) => {
  e.preventDefault();
  const save = $("edit").querySelector(".red");
  save.disabled = true;
  try {
    await api("menu", {
      id: editing,
      name: fields.title.value,
      price: Number(fields.price.value),
      category: fields.category.value,
      image: Number(fields.image.value),
      description: fields.description.value,
      available: fields.available.checked,
    });
    dialog.close();
    sync(true);
  } catch (e) {
    alert(e.message);
  } finally {
    save.disabled = false;
  }
};
