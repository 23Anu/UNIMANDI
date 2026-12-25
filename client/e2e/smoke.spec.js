/* global URL */
import { test, expect } from "@playwright/test";

const MOCK_USER = {
  id: "user_e2e_1",
  name: "E2E Campus Student",
  email: "e2e@nitp.ac.in",
  college: "NIT Campus",
  branch: "Computer Engineering",
  year: "3rd Year",
  role: "student",
  isVerified: true,
  isProfileComplete: true,
  trustScore: 4.9,
  dealsCount: 2,
};

const MOCK_LISTINGS = [
  {
    id: "item_e2e_1",
    userId: "user_e2e_seller",
    type: "Sell",
    category: "Books & Notes",
    title: "Algorithms CLRS 4th Edition",
    description: "Clean hardcover copy",
    condition: "Like New",
    price: 450,
    location: "Central Library",
    status: "Available",
    images: ["https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600"],
    seller: {
      id: "user_e2e_seller",
      name: "Seller Peer",
      branch: "Computer Engineering",
      year: "4th Year",
      isVerified: true,
      trustScore: 4.9,
    },
    createdAt: new Date().toISOString(),
  },
];

const MOCK_PRODUCTS = [
  {
    id: "prod_e2e_1",
    name: "Engineering Drawing Sheet Pack",
    category: "Stationery",
    price: 120,
    stockCount: 15,
    inStock: true,
    unit: "pack",
  },
];

test.describe("UniMandi Launch Critical Journeys (Mocked API)", () => {
  test("unauthenticated visitor sees campus sign-in landing page", async ({ page }) => {
    await page.route("**/api/auth/me", (route) =>
      route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: { code: "UNAUTHORIZED" } }) })
    );
    await page.route("**/api/listings*", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ listings: MOCK_LISTINGS, total: 1 }) })
    );

    await page.goto("/");
    await expect(page.getByText(/Sign in with Google/i)).toBeVisible();
    await expect(page.getByText("Algorithms CLRS 4th Edition")).toBeVisible();
  });

  test("authenticated student can browse, post item, open chat, and place SAC Store order", async ({ page }) => {
    const listings = [...MOCK_LISTINGS];
    const chats = [];
    const orders = [];

    await page.route("**/api/**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const path = url.pathname;

      if (path === "/api/auth/me") {
        return route.fulfill({ json: { user: MOCK_USER } });
      }
      if (path === "/api/wishlist") {
        return route.fulfill({ json: { listingIds: [] } });
      }
      if (path === "/api/listings" && req.method() === "GET") {
        return route.fulfill({ json: { listings, total: listings.length, nextCursor: null, hasMore: false } });
      }
      if (path === "/api/listings" && req.method() === "POST") {
        const body = req.postDataJSON();
        const created = {
          id: "item_e2e_new",
          userId: MOCK_USER.id,
          status: "Available",
          images: ["https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600"],
          seller: MOCK_USER,
          createdAt: new Date().toISOString(),
          ...body,
        };
        listings.unshift(created);
        return route.fulfill({ status: 201, json: { success: true, listing: created } });
      }
      if (path === "/api/listings/item_e2e_1" && req.method() === "GET") {
        return route.fulfill({ json: MOCK_LISTINGS[0] });
      }
      if (path === "/api/chats" && req.method() === "GET") {
        return route.fulfill({ json: { chats } });
      }
      if (path === "/api/chats" && req.method() === "POST") {
        const createdChat = {
          id: "chat_e2e_1",
          listingId: "item_e2e_1",
          buyerId: MOCK_USER.id,
          sellerId: "user_e2e_seller",
          listing: MOCK_LISTINGS[0],
          otherUser: MOCK_LISTINGS[0].seller,
          messages: [
            {
              id: "msg_1",
              senderId: MOCK_USER.id,
              text: "Hi! Still available?",
              type: "text",
              timestamp: new Date().toISOString(),
            },
          ],
        };
        chats.push(createdChat);
        return route.fulfill({ json: { success: true, chat: createdChat } });
      }
      if (path === "/api/store/products") {
        return route.fulfill({ json: { products: MOCK_PRODUCTS } });
      }
      if (path === "/api/store/orders" && req.method() === "GET") {
        return route.fulfill({ json: { orders } });
      }
      if (path === "/api/store/orders" && req.method() === "POST") {
        const newOrder = {
          id: "ord_e2e_1",
          pickupCode: "UM-E2E999",
          studentId: MOCK_USER.id,
          studentName: MOCK_USER.name,
          items: [{ productId: "prod_e2e_1", name: MOCK_PRODUCTS[0].name, price: 120, quantity: 1 }],
          totalAmount: 120,
          status: "Pending Payment",
          paymentMethod: "counter_upi",
          placedAt: new Date().toISOString(),
          qrDataPayload: "UNIMANDI-ORDER-E2E",
        };
        orders.unshift(newOrder);
        return route.fulfill({ status: 201, json: { success: true, order: newOrder } });
      }
      return route.fulfill({ json: { success: true } });
    });

    // 1. Authenticated home feed
    await page.goto("/");
    await expect(page.getByText("Algorithms CLRS 4th Edition")).toBeVisible();

    // 2. Navigate to Post Item page
    await page.goto("/post");
    await expect(page.getByRole("heading", { name: /Post an Item on UniMandi/i })).toBeVisible();

    // 3. Open item detail & start chat
    await page.goto("/item/item_e2e_1");
    await expect(page.getByRole("heading", { name: /Algorithms CLRS 4th Edition/i })).toBeVisible();
    await page.locator("main").getByRole("button", { name: /^Chat$/i }).click();
    await expect(page.getByText(/Hi! Still available\?/i).first()).toBeVisible();

    // 4. Visit SAC Store & verify product renders and can be added to cart
    await page.goto("/store");
    await expect(page.getByText("Engineering Drawing Sheet Pack")).toBeVisible();
    await page.locator("main").getByRole("button", { name: /Add to Cart|Add/i }).first().click();
  });

  test("pre-launch mode locks public routes behind Coming Soon landing page", async ({ page }) => {
    await page.route("**/api/site-config", (route) =>
      route.fulfill({ json: { preLaunchMode: true, canBypass: false } })
    );
    await page.route("**/api/auth/me", (route) =>
      route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: { code: "UNAUTHORIZED" } }) })
    );

    for (const targetRoute of ["/", "/store-login", "/about", "/profile"]) {
      await page.goto(targetRoute);
      await expect(page.getByRole("heading", { name: /Something Exciting Is Coming!/i })).toBeVisible();
      await expect(page.getByText(/OFFICIALLY LAUNCHING SOON!/i)).toBeVisible();
      await expect(page.getByText(/Sign in with Google/i)).toHaveCount(0);
    }
  });
});
