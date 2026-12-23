import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const API_BASE = process.env.EXPENSE_API_URL || "http://localhost:3000/api/expenses";
const CATEGORIES = ["Food", "Transport", "Bills", "Shopping", "Health", "Other"];

async function apiRequest(path = "", options = {}) {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: { "Content-Type": "application/json" },
      ...options
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  } catch (err) {
    throw new Error(`API unreachable (${API_BASE}). Ensure server.js is running. Details: ${err.message}`);
  }
}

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
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (search) params.set("search", search);
    const query = params.toString() ? `?${params.toString()}` : "";
    const expenses = await apiRequest(query);
    return {
      content: [{ type: "text", text: JSON.stringify(expenses, null, 2) }]
    };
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
    const created = await apiRequest("", {
      method: "POST",
      body: JSON.stringify({ title, amount, category, date })
    });
    return {
      content: [{ type: "text", text: `Added expense: ${JSON.stringify(created)}` }]
    };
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
    const updated = await apiRequest(`/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ title, amount, category, date })
    });
    return {
      content: [{ type: "text", text: `Updated expense: ${JSON.stringify(updated)}` }]
    };
  }
);

server.tool(
  "delete_expense",
  "Delete an expense by its ID",
  {
    id: z.string().min(1)
  },
  async ({ id }) => {
    await apiRequest(`/${id}`, { method: "DELETE" });
    return {
      content: [{ type: "text", text: `Deleted expense ${id}` }]
    };
  }
);

server.tool(
  "clear_all_expenses",
  "Delete all expenses from the tracker",
  {},
  async () => {
    await apiRequest("", { method: "DELETE" });
    return {
      content: [{ type: "text", text: "Cleared all expenses." }]
    };
  }
);

server.tool(
  "get_spending_summary",
  "Calculate total spending and breakdown by category",
  {},
  async () => {
    const expenses = await apiRequest();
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

const transport = new StdioServerTransport();
await server.connect(transport);