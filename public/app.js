const API_URL = "/api/expenses";
const POLL_INTERVAL_MS = 10000;

const CATEGORY_COLORS = {
  Food: "#f97316",
  Transport: "#3b82f6",
  Bills: "#eab308",
  Shopping: "#a855f7",
  Health: "#22c55e",
  Other: "#64748b"
};

let allExpenses = [];
let activeCategory = "All";
let lastSnapshot = "";
let pollTimer = null;

const syncStatusEl = document.getElementById("syncStatus");
const totalLabelEl = document.getElementById("totalLabel");
const totalAmountEl = document.getElementById("totalAmount");
const txCountEl = document.getElementById("txCount");
const topBadgeEl = document.getElementById("topBadge");
const topCategoryEl = document.getElementById("topCategory");
const topMetaEl = document.getElementById("topMeta");
const topMeterFillEl = document.getElementById("topMeterFill");
const catCountEl = document.getElementById("catCount");
const donutSegmentsEl = document.getElementById("donutSegments");
const donutPctEl = document.getElementById("donutPct");
const donutSubEl = document.getElementById("donutSub");
const donutLegendEl = document.getElementById("donutLegend");
const weekTotalEl = document.getElementById("weekTotal");
const dailyChartEl = document.getElementById("dailyChart");
const expenseFormEl = document.getElementById("expenseForm");
const titleInputEl = document.getElementById("titleInput");
const amountInputEl = document.getElementById("amountInput");
const categoryInputEl = document.getElementById("categoryInput");
const filterBarEl = document.getElementById("filterBar");
const expenseListEl = document.getElementById("expenseList");

function formatCurrency(value) {
  const num = Number(value) || 0;
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  })}`;
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function setSyncState(isOnline, label) {
  const textNode = syncStatusEl.querySelector("span:last-child");
  const dotNode = syncStatusEl.querySelector(".dot");
  if (textNode) textNode.textContent = label;
  if (dotNode) dotNode.style.opacity = isOnline ? "1" : "0.4";
}

function getFilteredExpenses() {
  if (activeCategory === "All") return allExpenses;
  return allExpenses.filter((item) => item.category === activeCategory);
}

function renderSummary(expenses) {
  const total = expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  totalLabelEl.textContent = activeCategory === "All" ? "Total Spent" : `${activeCategory} Spent`;
  totalAmountEl.textContent = formatCurrency(total);
  txCountEl.textContent = `${expenses.length} ${expenses.length === 1 ? "transaction" : "transactions"}`;
}

function renderTopCategory(expenses) {
  if (!expenses.length) {
    topBadgeEl.textContent = "—";
    topCategoryEl.textContent = "No data yet";
    topMetaEl.textContent = "Add an expense or prompt Claude";
    topMeterFillEl.style.width = "0%";
    return;
  }

  const totalsByCat = {};
  let grandTotal = 0;

  for (const item of expenses) {
    const amt = Number(item.amount || 0);
    totalsByCat[item.category] = (totalsByCat[item.category] || 0) + amt;
    grandTotal += amt;
  }

  const sorted = Object.entries(totalsByCat).sort((a, b) => b[1] - a[1]);
  const [topCat, topVal] = sorted[0];
  const pct = grandTotal > 0 ? Math.round((topVal / grandTotal) * 100) : 0;

  topBadgeEl.textContent = topCat.slice(0, 2).toUpperCase();
  topCategoryEl.textContent = topCat;
  topMetaEl.textContent = `${formatCurrency(topVal)} · ${pct}% of total`;
  topMeterFillEl.style.width = `${pct}%`;
  topMeterFillEl.style.background = CATEGORY_COLORS[topCat] || "#64748b";
}

function renderDonutChart(expenses) {
  const totalsByCat = {};
  let grandTotal = 0;

  for (const item of expenses) {
    const amt = Number(item.amount || 0);
    totalsByCat[item.category] = (totalsByCat[item.category] || 0) + amt;
    grandTotal += amt;
  }

  const entries = Object.entries(totalsByCat).sort((a, b) => b[1] - a[1]);
  catCountEl.textContent = `${entries.length} active`;
  donutSegmentsEl.innerHTML = "";
  donutLegendEl.innerHTML = "";

  if (!entries.length || grandTotal <= 0) {
    donutPctEl.textContent = "0%";
    donutSubEl.textContent = "Top";
    return;
  }

  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  for (const [cat, val] of entries) {
    const fraction = val / grandTotal;
    const dash = fraction * circumference;
    const color = CATEGORY_COLORS[cat] || "#64748b";

    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", "60");
    circle.setAttribute("cy", "60");
    circle.setAttribute("r", String(radius));
    circle.setAttribute("fill", "none");
    circle.setAttribute("stroke", color);
    circle.setAttribute("stroke-width", "12");
    circle.setAttribute("stroke-dasharray", `${dash} ${circumference - dash}`);
    circle.setAttribute("stroke-dashoffset", String(-offset));
    circle.setAttribute("transform", "rotate(-90 60 60)");
    donutSegmentsEl.appendChild(circle);

    offset += dash;

    const row = document.createElement("div");
    row.className = "legend-item";
    row.style.display = "flex";
    row.style.justifyContent = "space-between";
    row.style.alignItems = "center";
    row.style.gap = "8px";
    row.innerHTML = `<span style="display:flex;align-items:center;gap:6px;"><span style="width:8px;height:8px;border-radius:50%;background:${color};display:inline-block;"></span>${escapeHtml(cat)}</span><span>${Math.round(fraction * 100)}%</span>`;
    donutLegendEl.appendChild(row);
  }

  const [topCat, topVal] = entries[0];
  donutPctEl.textContent = `${Math.round((topVal / grandTotal) * 100)}%`;
  donutSubEl.textContent = topCat;
}

function renderDailyChart(expenses) {
  const days = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-IN", { weekday: "short" });
    days.push({ key, label, total: 0 });
  }

  const dayMap = new Map(days.map((d) => [d.key, d]));
  let weekSum = 0;

  for (const item of expenses) {
    const dateKey = String(item.date || "").slice(0, 10);
    if (dayMap.has(dateKey)) {
      const amt = Number(item.amount || 0);
      dayMap.get(dateKey).total += amt;
      weekSum += amt;
    }
  }

  weekTotalEl.textContent = formatCurrency(weekSum);
  const maxVal = Math.max(...days.map((d) => d.total), 1);

  dailyChartEl.innerHTML = days
    .map((d) => {
      const heightPct = d.total > 0 ? Math.max((d.total / maxVal) * 100, 8) : 4;
      return `
        <div class="bar-col" title="${d.key}: ${formatCurrency(d.total)}" style="display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:6px;">
          <div style="width:100%;max-width:24px;height:${heightPct}%;border-radius:6px;background:${d.total > 0 ? "currentColor" : "rgba(128,128,128,0.2)"};transition:height 0.25s ease;"></div>
          <span style="font-size:11px;opacity:0.7;">${d.label}</span>
        </div>
      `;
    })
    .join("");
}

function renderList(expenses) {
  if (!expenses.length) {
    expenseListEl.innerHTML = `<div class="card" style="text-align:center;opacity:0.65;">No expenses found</div>`;
    return;
  }

  const sorted = [...expenses].sort((a, b) => {
    const dateDiff = String(b.date || "").localeCompare(String(a.date || ""));
    if (dateDiff !== 0) return dateDiff;
    return Number(b.createdAt || 0) - Number(a.createdAt || 0);
  });

  expenseListEl.innerHTML = sorted
    .map((item) => {
      const color = CATEGORY_COLORS[item.category] || "#64748b";
      return `
        <article class="card expense-item" style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
          <div style="display:flex;align-items:center;gap:12px;min-width:0;">
            <span style="width:10px;height:10px;border-radius:50%;background:${color};flex-shrink:0;"></span>
            <div style="min-width:0;">
              <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.title)}</div>
              <div style="font-size:12px;opacity:0.65;">${escapeHtml(item.category)} · ${escapeHtml(item.date || "")}</div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-shrink:0;">
            <span style="font-weight:600;">${formatCurrency(item.amount)}</span>
            <button type="button" data-delete-id="${escapeHtml(item.id)}" style="background:transparent;border:none;color:inherit;opacity:0.55;cursor:pointer;font-size:16px;padding:4px;" aria-label="Delete">×</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderAll() {
  const filtered = getFilteredExpenses();
  renderSummary(filtered);
  renderTopCategory(allExpenses);
  renderDonutChart(allExpenses);
  renderDailyChart(allExpenses);
  renderList(filtered);
}

async function fetchExpenses(force = false) {
  try {
    const res = await fetch(API_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : [];
    const snapshot = JSON.stringify(list);

    if (force || snapshot !== lastSnapshot) {
      allExpenses = list;
      lastSnapshot = snapshot;
      renderAll();
    }

    setSyncState(true, "MCP Live");
  } catch (err) {
    setSyncState(false, "Syncing...");
    console.error("Sync failed:", err);
  }
}

expenseFormEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = titleInputEl.value.trim();
  const amount = Number(amountInputEl.value);
  const category = categoryInputEl.value;

  if (!title || !Number.isFinite(amount) || amount <= 0) return;

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, amount, category })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    expenseFormEl.reset();
    await fetchExpenses(true);
  } catch (err) {
    console.error("Add failed:", err);
  }
});

filterBarEl.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  activeCategory = chip.dataset.cat || "All";
  filterBarEl.querySelectorAll(".chip").forEach((el) => {
    el.classList.toggle("active", el === chip);
  });
  renderAll();
});

expenseListEl.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-delete-id]");
  if (!btn) return;
  const id = btn.dataset.deleteId;
  if (!id) return;

  try {
    const res = await fetch(`${API_URL}/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await fetchExpenses(true);
  } catch (err) {
    console.error("Delete failed:", err);
  }
});

function startPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    if (document.visibilityState === "visible") {
      fetchExpenses();
    }
  }, POLL_INTERVAL_MS);
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    fetchExpenses();
  }
});

fetchExpenses(true);
startPolling();
