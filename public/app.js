import express from "express";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "expenses.json");
const PORT = process.env.PORT || 3000;
const CATEGORIES = ["Food", "Transport", "Bills", "Shopping", "Health", "Other"];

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

function createMcpServer() {
  const server = new McpServer({
    name: "expense-tracker",
    version: "1.0.0"
  });

  server.tool(
    "list_expenses",
    "Fetch all expenses, optionally filtered by category or search text",
    {
      category: z.enum(CATEGORIES).optional(),
      search: z.string().optional()
    },
    async ({ category, search }) => {
      let expenses = await readExpenses();
      if (category) {
        expenses = expenses.filter((e) => e.category.toLowerCase() === category.toLowerCase());
      }
      if (search) {
        const q = search.toLowerCase();
        expenses = expenses.filter(
          (e) => e.title.toLowerCase().includes(q) || e.category.toLowerCase().includes(q)
        );
      }
      return { content: [{ type: "text", text: JSON.stringify(expenses, null, 2) }] };
    }
  );

  server.tool(
    "add_expense",
    "Add a new expense to the tracker and update the live UI",
    {
      title: z.string().min(1),
      amount: z.number().positive(),
      category: z.enum(CATEGORIES).default("Other"),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
    },
    async ({ title, amount, category, date }) => {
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
      return { content: [{ type: "text", text: `Added expense: ${JSON.stringify(item)}` }] };
    }
  );

  server.tool(
    "update_expense",
    "Update an existing expense by its ID",
    {
      id: z.string().min(1),
      title: z.string().min(1).optional(),
      amount: z.number().positive().optional(),
      category: z.enum(CATEGORIES).optional(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
    },
    async ({ id, title, amount, category, date }) => {
      const expenses = await readExpenses();
      const idx = expenses.findIndex((e) => e.id === id);
      if (idx === -1) {
        return { content: [{ type: "text", text: `Expense ${id} not found` }], isError: true };
      }
      if (title !== undefined) expenses[idx].title = String(title).trim();
      if (amount !== undefined) expenses[idx].amount = Number(amount.toFixed(2));
      if (category !== undefined) expenses[idx].category = category;
      if (date !== undefined) expenses[idx].date = date;
      await writeExpenses(expenses);
      return { content: [{ type: "text", text: `Updated expense: ${JSON.stringify(expenses[idx])}` }] };
    }
  );

  server.tool(
    "delete_expense",
    "Delete an expense by its ID",
    { id: z.string().min(1) },
    async ({ id }) => {
      const expenses = await readExpenses();
      const filtered = expenses.filter((e) => e.id !== id);
      if (filtered.length === expenses.length) {
        return { content: [{ type: "text", text: `Expense ${id} not found` }], isError: true };
      }
      await writeExpenses(filtered);
      return { content: [{ type: "text", text: `Deleted expense ${id}` }] };
    }
  );

  server.tool(
    "clear_all_expenses",
    "Delete all expenses from the tracker",
    {},
    async () => {
      await writeExpenses([]);
      return { content: [{ type: "text", text: "Cleared all expenses." }] };
    }
  );

  server.tool(
    "get_spending_summary",
    "Calculate total spending and breakdown by category",
    {},
    async () => {
      const expenses = await readExpenses();
      const total = expenses.reduce((sum, e) => sum + e.amount, 0);
      const byCategory = {};
      for (const e of expenses) {
        byCategory[e.category] = Number(((byCategory[e.category] || 0) + e.amount).toFixed(2));
      }
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ count: expenses.length, total: Number(total.toFixed(2)), byCategory }, null, 2)
          }
        ]
      };
    }
  );

  return server;
}

app.post("/mcp", async (req, res) => {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined
  });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  }
});

app.get("/mcp", (_req, res) => {
  res.status(405).json({ error: "Method not allowed" });
});

app.delete("/mcp", (_req, res) => {
  res.status(405).json({ error: "Method not allowed" });
});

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
    console.log(`Remote MCP endpoint ready at http://localhost:${PORT}/mcp`);
  });
});