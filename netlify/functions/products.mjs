import { getStore } from "@netlify/blobs";
import seedData from "./products-seed.json" with { type: "json" };

const STORE_NAME = "products";
const ALL_KEY = "all-products";

async function getAllProducts() {
  const store = getStore({ name: STORE_NAME, consistency: "strong" });
  let products = await store.get(ALL_KEY, { type: "json" });
  if (!products) {
    // Auto-seed from bundled data on first access
    await store.setJSON(ALL_KEY, seedData);
    products = seedData;
  }
  return products;
}

export default async (req) => {
  const url = new URL(req.url);
  const method = req.method;

  // CORS headers
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Admin-Password",
    "Content-Type": "application/json",
  };

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }

  try {
    const store = getStore({ name: STORE_NAME, consistency: "strong" });
    const pathParts = url.pathname.replace("/api/products", "").split("/").filter(Boolean);

    // GET /api/products — all products
    if (method === "GET" && pathParts.length === 0) {
      const products = await getAllProducts();
      return new Response(JSON.stringify(products), { headers });
    }

    // GET /api/products/:id — single product
    if (method === "GET" && pathParts.length === 1) {
      const products = await getAllProducts();
      const product = products.find((p) => p.id === pathParts[0]);
      if (!product) {
        return new Response(JSON.stringify({ error: "Product not found" }), { status: 404, headers });
      }
      return new Response(JSON.stringify(product), { headers });
    }

    // --- Admin operations (password protected) ---
    const adminPassword = Netlify.env.get("ADMIN_PASSWORD") || "admin123";
    const providedPassword = req.headers.get("X-Admin-Password");
    if (providedPassword !== adminPassword) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
    }

    // POST /api/products/seed — re-seed from bundled data
    if (method === "POST" && pathParts[0] === "seed") {
      await store.setJSON(ALL_KEY, seedData);
      return new Response(JSON.stringify({ message: "Seeded " + seedData.length + " products" }), { headers });
    }

    // POST /api/products — add new product
    if (method === "POST" && pathParts.length === 0) {
      const newProduct = await req.json();
      if (!newProduct.id || !newProduct.name) {
        return new Response(JSON.stringify({ error: "id and name are required" }), { status: 400, headers });
      }
      const products = await getAllProducts();
      if (products.find((p) => p.id === newProduct.id)) {
        return new Response(JSON.stringify({ error: "Product with this ID already exists" }), { status: 409, headers });
      }
      products.push(newProduct);
      await store.setJSON(ALL_KEY, products);
      return new Response(JSON.stringify({ message: "Product added", product: newProduct }), { status: 201, headers });
    }

    // PUT /api/products/:id — update product
    if (method === "PUT" && pathParts.length === 1) {
      const updates = await req.json();
      const products = await getAllProducts();
      const idx = products.findIndex((p) => p.id === pathParts[0]);
      if (idx === -1) {
        return new Response(JSON.stringify({ error: "Product not found" }), { status: 404, headers });
      }
      products[idx] = { ...products[idx], ...updates, id: pathParts[0] };
      await store.setJSON(ALL_KEY, products);
      return new Response(JSON.stringify({ message: "Product updated", product: products[idx] }), { headers });
    }

    // DELETE /api/products/:id — delete product
    if (method === "DELETE" && pathParts.length === 1) {
      const products = await getAllProducts();
      const idx = products.findIndex((p) => p.id === pathParts[0]);
      if (idx === -1) {
        return new Response(JSON.stringify({ error: "Product not found" }), { status: 404, headers });
      }
      products.splice(idx, 1);
      await store.setJSON(ALL_KEY, products);
      return new Response(JSON.stringify({ message: "Product deleted" }), { headers });
    }

    return new Response(JSON.stringify({ error: "Not found" }), { status: 404, headers });
  } catch (err) {
    console.error("Products API error:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), { status: 500, headers });
  }
};

export const config = {
  path: ["/api/products", "/api/products/*"],
};
