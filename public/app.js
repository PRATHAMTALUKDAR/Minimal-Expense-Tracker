const API_URL = "/api/expenses";
const POLL_INTERVAL_MS = 10000;
const STORAGE_KEY = "minimal_expense_tracker_items";
const THEME_KEY = "minimal_expense_tracker_theme";

const CATEGORY_COLORS = {
  Food: "#3b82f6",
  Transport: "#10b981",
  Bills: "#f59e0b",
  Shopping: "#8b5cf6",
  Health: "#f43f5e",
  Other: "#64748b"
};

let allExpenses = [];
let activeCategory = "All";
let lastSnapshot = "";
let pollTimer = null;
let previousTotal = null;
let toastTimer = null;
let themeBusy = false;

const syncStatusEl = document.getElementById("syncStatus");
const themeToggleEl = document.getElementById("themeToggle");
const toastPillEl = document.getElementById("toastPill");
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
const addBtnEl = document.getElementById("addBtn");
const filterBarEl = document.getElementById("filterBar");
const expenseListEl = document.getElementById("expenseList");

/* Bottom Pill Toast */
function showToast(message) {
  if (!toastPillEl) return;
  toastPillEl.textContent = message;
  toastPillEl.classList.add("show");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastPillEl.classList.remove("show");
  }, 3000);
}

/* Local Date Helpers */
function toLocalDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getExpenseDateKey(item) {
  const raw = String(item?.date || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return toLocalDateKey(parsed);
    }
  }
  if (item?.createdAt) {
    const parsed = new Date(Number(item.createdAt));
    if (!Number.isNaN(parsed.getTime())) {
      return toLocalDateKey(parsed);
    }
  }
  return "";
}

/* =========================================================
   Rebuilt Theme Changer: Curved Diagonal Curtain Sweep
   ========================================================= */
function setTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {}
}

(function initTheme() {
  try {
    setTheme(localStorage.getItem(THEME_KEY) || "dark");
  } catch {
    setTheme("dark");
  }
})();

function createCurtainFrames(vw, vh, reverse = false) {
  const STEPS = 14;
  const ARC_POINTS = 10;
  const frames = [];

  for (let s = 0; s <= STEPS; s++) {
    const progress = s / STEPS;
    // Sweep diagonal parameter from -0.25 (off top-right) to 2.35 (past bottom-left)
    const d = -0.25 + progress * 2.6;
    const bulge = Math.sin(progress * Math.PI) * 0.14;

    // Leading diagonal line spans from top/right edge to bottom/left edge
    const startX = vw * (1 - d * 0.55);
    const startY = -vh * 0.15;
    const endX = vw * (1.25 - d * 1.15);
    const endY = vh * 1.15;

    const pts = [`${(vw + 40).toFixed(1)}px ${(-40).toFixed(1)}px`];

    for (let i = 0; i <= ARC_POINTS; i++) {
      const u = i / ARC_POINTS;
      const curveOffset = Math.sin(u * Math.PI) * bulge * vw;
      const x = startX + (endX - startX) * u - curveOffset;
      const y = startY + (endY - startY) * u;
      pts.push(`${x.toFixed(1)}px ${y.toFixed(1)}px`);
    }

    pts.push(`${(vw + 40).toFixed(1)}px ${(vh + 40).toFixed(1)}px`);
    frames.push(`polygon(${pts.join(", ")})`);
  }

  return reverse ? frames.reverse() : frames;
}

themeToggleEl.addEventListener("click", async () => {
  if (themeBusy) return;

  const current = document.documentElement.getAttribute("data-theme") || "dark";
  const nextTheme = current === "dark" ? "light" : "dark";
  const goingDark = nextTheme === "dark";

  themeToggleEl.classList.add("is-toggling");
  setTimeout(() => themeToggleEl.classList.remove("is-toggling"), 450);

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (typeof document.startViewTransition !== "function" || reducedMotion) {
    setTheme(nextTheme);
    return;
  }

  themeBusy = true;
  const root = document.documentElement;
  const vw = root.clientWidth || window.innerWidth;
  const vh = root.clientHeight || window.innerHeight;
  const directionClass = goingDark ? "vt-to-dark" : "vt-to-light";

  root.classList.add("vt-active", directionClass);

  let anim = null;
  try {
    const transition = document.startViewTransition(() => {
      setTheme(nextTheme);
    });

    await transition.ready;

    const clipPathFrames = createCurtainFrames(vw, vh, goingDark);
    const pseudoElement = goingDark
      ? "::view-transition-old(root)"
      : "::view-transition-new(root)";

    anim = root.animate(
      { clipPath: clipPathFrames },
      {
        duration: 900,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "forwards",
        pseudoElement
      }
    );

    await anim.finished;
    await transition.finished;
  } catch (err) {
    setTheme(nextTheme);
  } finally {
    if (anim) {
      try {
        anim.cancel();
      } catch {}
    }
    root.classList.remove("vt-active", "vt-to-light", "vt-to-dark");
    themeBusy = false;
  }
});

/* Local Storage Helpers */
function loadLocalExpenses() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalExpenses(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {}
}

/* Custom Select Elements */
const categorySelectEl = document.getElementById("categorySelect");
const selectTriggerEl = document.getElementById("selectTrigger");
const selectMenuEl = document.getElementById("selectMenu");
const selectDotEl = document.getElementById("selectDot");
const selectLabelEl = document.getElementById("selectLabel");

function setCategoryValue(value) {
  const safeVal = CATEGORY_COLORS[value] ? value : "Food";
  categoryInputEl.value = safeVal;
  selectLabelEl.textContent = safeVal;
  selectDotEl.style.background = CATEGORY_COLORS[safeVal];

  selectMenuEl.querySelectorAll(".select-option").forEach((opt) => {
    const isSelected = opt.dataset.value === safeVal;
    opt.classList.toggle("active", isSelected);
    opt.setAttribute("aria-selected", String(isSelected));
  });
}

function toggleSelectMenu(forceOpen) {
  const shouldOpen =
    typeof forceOpen === "boolean"
      ? forceOpen
      : !categorySelectEl.classList.contains("open");
  categorySelectEl.classList.toggle("open", shouldOpen);
  selectTriggerEl.setAttribute("aria-expanded", String(shouldOpen));
}

selectTriggerEl.addEventListener("click", (e) => {
  e.stopPropagation();
  toggleSelectMenu();
});

selectMenuEl.addEventListener("click", (e) => {
  const option = e.target.closest(".select-option");
  if (!option) return;
  setCategoryValue(option.dataset.value);
  toggleSelectMenu(false);
});

document.addEventListener("click", (e) => {
  if (!categorySelectEl.contains(e.target)) {
    toggleSelectMenu(false);
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") toggleSelectMenu(false);
});

function formatCurrency(value) {
  const num = Number(value) || 0;
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  })}`;
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = String(text ?? "");
  return div.innerHTML;
}

function setSyncState(isOnline, label) {
  const textNode = syncStatusEl.querySelector("span:last-child");
  if (textNode) textNode.textContent = label;
  syncStatusEl.classList.toggle("offline", !isOnline);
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

  if (previousTotal !== null && previousTotal !== total) {
    totalAmountEl.classList.remove("bump");
    void totalAmountEl.offsetWidth;
    totalAmountEl.classList.add("bump");
    setTimeout(() => totalAmountEl.classList.remove("bump"), 220);
  }
  previousTotal = total;
}

function renderTopCategory(expenses) {
  if (!expenses.length) {
    topBadgeEl.textContent = "—";
    topBadgeEl.style.background = CATEGORY_COLORS.Other;
    topCategoryEl.textContent = "No data yet";
    topMetaEl.textContent = "Add an expense or prompt Claude";
    topMeterFillEl.style.width = "0%";
    topMeterFillEl.style.background = CATEGORY_COLORS.Other;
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
  const color = CATEGORY_COLORS[topCat] || CATEGORY_COLORS.Other;

  topBadgeEl.textContent = topCat.slice(0, 2).toUpperCase();
  topBadgeEl.style.background = color;
  topCategoryEl.textContent = topCat;
  topMetaEl.textContent = `${formatCurrency(topVal)} · ${pct}% of total`;
  topMeterFillEl.style.background = color;
  requestAnimationFrame(() => {
    topMeterFillEl.style.width = `${pct}%`;
  });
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
    const color = CATEGORY_COLORS[cat] || CATEGORY_COLORS.Other;

    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("class", "donut-seg");
    circle.setAttribute("cx", "60");
    circle.setAttribute("cy", "60");
    circle.setAttribute("r", String(radius));
    circle.setAttribute("stroke", color);
    circle.setAttribute("stroke-dasharray", `0 ${circumference}`);
    circle.setAttribute("stroke-dashoffset", String(-offset));
    donutSegmentsEl.appendChild(circle);

    requestAnimationFrame(() => {
      circle.setAttribute("stroke-dasharray", `${dash} ${circumference - dash}`);
    });

    offset += dash;

    const row = document.createElement("div");
    row.className = "legend-row";
    row.innerHTML = `
      <span class="legend-left">
        <span class="legend-swatch" style="background:${color};"></span>
        <span>${escapeHtml(cat)}</span>
      </span>
      <span class="legend-val">${Math.round(fraction * 100)}%</span>
    `;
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
    const key = toLocalDateKey(d);
    const label = d.toLocaleDateString("en-IN", { weekday: "short" });
    days.push({ key, label, total: 0 });
  }

  const dayMap = new Map(days.map((d) => [d.key, d]));
  let weekSum = 0;

  for (const item of expenses) {
    const dateKey = getExpenseDateKey(item);
    if (dayMap.has(dateKey)) {
      const amt = Number(item.amount || 0);
      dayMap.get(dateKey).total += amt;
      weekSum += amt;
    }
  }

  weekTotalEl.textContent = formatCurrency(weekSum);
  const maxVal = Math.max(...days.map((d) => d.total), 0);

  dailyChartEl.innerHTML = days
    .map((d) => {
      const isMax = maxVal > 0 && d.total === maxVal;
      const heightPct = maxVal > 0 && d.total > 0 ? Math.max((d.total / maxVal) * 100, 10) : 0;
      return `
        <div class="bar-col${isMax ? " is-max" : ""}" title="${d.key}: ${formatCurrency(d.total)}">
          <span class="bar-tip">${formatCurrency(d.total)}</span>
          <div class="bar-pill-track">
            <div class="bar-pill" data-height="${heightPct}" style="height:0%;"></div>
          </div>
          <span class="bar-day">${d.label}</span>
        </div>
      `;
    })
    .join("");

  requestAnimationFrame(() => {
    dailyChartEl.querySelectorAll(".bar-pill").forEach((bar) => {
      bar.style.height = `${bar.dataset.height}%`;
    });
  });
}

function renderList(expenses) {
  if (!expenses.length) {
    expenseListEl.innerHTML = `<div class="empty">No expenses found</div>`;
    return;
  }

  const sorted = [...expenses].sort((a, b) => {
    const dateDiff = getExpenseDateKey(b).localeCompare(getExpenseDateKey(a));
    if (dateDiff !== 0) return dateDiff;
    return Number(b.createdAt || 0) - Number(a.createdAt || 0);
  });

  expenseListEl.innerHTML = sorted
    .map((item, idx) => {
      const color = CATEGORY_COLORS[item.category] || CATEGORY_COLORS.Other;
      const abbr = escapeHtml((item.category || "OT").slice(0, 2).toUpperCase());
      const delay = Math.min(idx * 35, 280);
      return `
        <article class="item" style="--item-delay:${delay}ms;">
          <div class="item-left">
            <div class="item-icon" style="background:${color};">${abbr}</div>
            <div class="item-meta">
              <div class="item-title">${escapeHtml(item.title)}</div>
              <div class="item-sub">${escapeHtml(item.category)} · ${escapeHtml(getExpenseDateKey(item))}</div>
            </div>
          </div>
          <div class="item-right">
            <span class="item-amount">${formatCurrency(item.amount)}</span>
            <button type="button" class="btn-del" data-delete-id="${escapeHtml(item.id)}" aria-label="Delete expense">×</button>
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
    saveLocalExpenses(list);
    const snapshot = JSON.stringify(list);

    if (force || snapshot !== lastSnapshot) {
      allExpenses = list;
      lastSnapshot = snapshot;
      renderAll();
    }

    setSyncState(true, "MCP Live");
  } catch (err) {
    const localList = loadLocalExpenses();
    const snapshot = JSON.stringify(localList);
    if (force || snapshot !== lastSnapshot) {
      allExpenses = localList;
      lastSnapshot = snapshot;
      renderAll();
    }
    setSyncState(false, "Local Mode");
  }
}

titleInputEl.addEventListener("input", () => titleInputEl.classList.remove("input-error"));
amountInputEl.addEventListener("input", () => amountInputEl.classList.remove("input-error"));

expenseFormEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = titleInputEl.value.trim();
  const rawAmount = amountInputEl.value.trim();
  const amount = Number(rawAmount);
  const category = categoryInputEl.value;

  titleInputEl.classList.remove("input-error");
  amountInputEl.classList.remove("input-error");

  if (!title && !rawAmount) {
    titleInputEl.classList.add("input-error");
    amountInputEl.classList.add("input-error");
    showToast("Please enter a title and amount");
    return;
  }

  if (!title) {
    titleInputEl.classList.add("input-error");
    titleInputEl.focus();
    showToast("Please enter an expense title");
    return;
  }

  if (!rawAmount || !Number.isFinite(amount) || amount <= 0) {
    amountInputEl.classList.add("input-error");
    amountInputEl.focus();
    showToast("Please enter a valid amount");
    return;
  }

  addBtnEl.disabled = true;
  const todayStr = toLocalDateKey(new Date());

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, amount, category, date: todayStr })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    expenseFormEl.reset();
    setCategoryValue("Food");
    await fetchExpenses(true);
  } catch (err) {
    const newItem = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      amount,
      category,
      date: todayStr,
      createdAt: Date.now()
    };
    allExpenses = [newItem, ...allExpenses];
    saveLocalExpenses(allExpenses);
    lastSnapshot = JSON.stringify(allExpenses);
    expenseFormEl.reset();
    setCategoryValue("Food");
    renderAll();
    setSyncState(false, "Local Mode");
  } finally {
    addBtnEl.disabled = false;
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

  const row = btn.closest(".item");
  if (row) row.classList.add("removing");

  try {
    if (!id.startsWith("local-")) {
      const res = await fetch(`${API_URL}/${encodeURIComponent(id)}`, {
        method: "DELETE"
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setTimeout(() => fetchExpenses(true), 220);
      return;
    }
    throw new Error("Local item");
  } catch (err) {
    setTimeout(() => {
      allExpenses = allExpenses.filter((item) => String(item.id) !== String(id));
      saveLocalExpenses(allExpenses);
      lastSnapshot = JSON.stringify(allExpenses);
      renderAll();
    }, 220);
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

setCategoryValue("Food");
fetchExpenses(true);
startPolling();