import express from "express";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "expenses.json");
const PORT = process.env.PORT || 3000;

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const clients = new Set();

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, "[]", "utf-8");
  }
}

async function readExpenses() {
  await ensureStore();
  const raw = await fs.readFile(DATA_FILE, "utf-8");
  return JSON.parse(raw);
}

async function writeExpenses(expenses) {
  await ensureStore();
  await fs.writeFile(DATA_FILE, JSON.stringify(expenses, null, 2), "utf-8");
  broadcast({ type: "sync", expenses });
}

function broadcast(payload) {
  const data = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    res.write(data);
  }
}

app.get("/api/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  res.write(`data: ${JSON.stringify({ type: "connected" })}\n\n`);
  clients.add(res);
  req.on("close", () => clients.delete(res));
});

app.get("/api/expenses", async (req, res) => {
  let expenses = await readExpenses();
  const { category, search } = req.query;
  if (category && category !== "All") {
    expenses = expenses.filter((e) => e.category.toLowerCase() === category.toLowerCase());
  }
  if (search) {
    const q = search.toLowerCase();
    expenses = expenses.filter(
      (e) => e.title.toLowerCase().includes(q) || e.category.toLowerCase().includes(q)
    );
  }
  res.json(expenses);
});

app.post("/api/expenses", async (req, res) => {
  const { title, amount, category = "Other", date } = req.body;
  if (!title || typeof amount !== "number" || Number.isNaN(amount) || amount <= 0) {
    return res.status(400).json({ error: "Valid title and positive numeric amount are required" });
  }
  const expenses = await readExpenses();
  const item = {
    id: crypto.randomUUID().slice(0, 8),
    title: String(title).trim(),
    amount: Number(amount.toFixed(2)),
    category,
    date: date || new Date().toISOString().split("T")[0],
    createdAt: Date.now()
  };
  expenses.unshift(item);
  await writeExpenses(expenses);
  res.status(201).json(item);
});

app.patch("/api/expenses/:id", async (req, res) => {
  const expenses = await readExpenses();
  const idx = expenses.findIndex((e) => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Expense not found" });
  const { title, amount, category, date } = req.body;
  if (title !== undefined) expenses[idx].title = String(title).trim();
  if (amount !== undefined && typeof amount === "number" && amount > 0) {
    expenses[idx].amount = Number(amount.toFixed(2));
  }
  if (category !== undefined) expenses[idx].category = category;
  if (date !== undefined) expenses[idx].date = date;
  await writeExpenses(expenses);
  res.json(expenses[idx]);
});

app.delete("/api/expenses/:id", async (req, res) => {
  const expenses = await readExpenses();
  const filtered = expenses.filter((e) => e.id !== req.params.id);
  if (filtered.length === expenses.length) {
    return res.status(404).json({ error: "Expense not found" });
  }
  await writeExpenses(filtered);
  res.json({ deleted: req.params.id });
});

app.delete("/api/expenses", async (_req, res) => {
  await writeExpenses([]);
  res.json({ cleared: true });
});

ensureStore().then(() => {
  app.listen(PORT, () => {
    console.log(`Expense tracker running at http://localhost:${PORT}`);
  });
});