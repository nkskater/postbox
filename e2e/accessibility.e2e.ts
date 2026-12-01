import fs from "node:fs";
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import type { Browser, Page } from "playwright-core";
import { launch, openApp } from "./helpers";

const baseUrl = inject("baseUrl");
const targetUrl = inject("targetUrl");
const axeSource = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(async () => {
  await browser?.close();
});

const post = async (path: string, body: unknown) =>
  (
    await fetch(baseUrl + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  ).json();

/** The rules the app must pass on every main screen (names, labels, contrast and the tree structure). */
const RULES = [
  "button-name",
  "label",
  "aria-input-field-name",
  "color-contrast",
  "aria-required-children",
  "aria-required-parent",
  "aria-required-attr",
  "aria-allowed-attr",
  "aria-valid-attr-value",
  "landmark-one-main",
  "landmark-no-duplicate-main",
  "page-has-heading-one",
];

/** Run axe in the page (evaluated over the DevTools protocol, so the page's script policy does not apply). */
async function violations(page: Page, screen: string) {
  // Let transitions (dialogs, theme switch) settle so contrast is measured on final colours.
  await page.waitForTimeout(300);
  const result = await page.evaluate(
    async ([source, rules]) => {
      if (!("axe" in window)) (0, eval)(source as string);
      const axe = (window as unknown as { axe: { run: (ctx: Document, o: unknown) => Promise<unknown> } }).axe;
      return (await axe.run(document, { runOnly: { type: "rule", values: rules } })) as {
        violations: { id: string; nodes: { target: string[]; failureSummary: string }[] }[];
      };
    },
    [axeSource, RULES] as const,
  );
  return result.violations.flatMap((v) =>
    v.nodes.map((n) => `${screen}: ${v.id} ${n.target.join(" ")} ${n.failureSummary.split("\n")[1] ?? ""}`),
  );
}

async function setup() {
  const workspaceId = ((await (await fetch(`${baseUrl}/api/workspaces`)).json()) as { id: string }[])[0].id;
  const collection = (await post("/api/folders", { workspaceId, parentId: null, name: "A11y collection" })) as {
    id: string;
  };
  const folder = (await post("/api/folders", { workspaceId, parentId: collection.id, name: "A11y folder" })) as {
    id: string;
  };
  for (const name of ["A11y first", "A11y second"])
    await post("/api/requests", {
      workspaceId,
      folderId: folder.id,
      request: { name, method: "GET", url: `${targetUrl}/${name.split(" ")[1]}` },
    });
}

const treeItem = (page: Page, name: string) => page.getByRole("treeitem", { name, exact: true });

async function expand(page: Page, name: string) {
  const item = treeItem(page, name);
  if ((await item.getAttribute("aria-expanded")) !== "true") await item.click();
  await expect.poll(() => item.getAttribute("aria-expanded")).toBe("true");
}

describe("accessibility (LAB-273)", () => {
  beforeAll(setup);

  it("has no naming, labelling, contrast or tree violations on the main screens in both themes", async () => {
    const { page, context, errors } = await openApp(browser, baseUrl);
    const found: string[] = [];
    try {
      for (const theme of ["dark", "light"] as const) {
        if (theme === "light") {
          await page.getByTitle("Toggle theme").click();
          await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("light"))).toBe(true);
        }
        await treeItem(page, "A11y collection").waitFor();
        found.push(...(await violations(page, `${theme} home`)));

        await expand(page, "A11y collection");
        await expand(page, "A11y folder");
        await treeItem(page, "GET A11y first").dblclick();
        await page.getByRole("button", { name: "Send", exact: true }).click();
        await page.getByText('"ok": true').first().waitFor();
        found.push(...(await violations(page, `${theme} request with response`)));

        await page.getByTitle(/^Settings \(/).click();
        await page.locator("nav", { hasText: "Server (environment)" }).waitFor();
        found.push(...(await violations(page, `${theme} settings`)));
      }
    } finally {
      // The theme is a saved setting on the shared server: put it back for the other test files.
      if (await page.evaluate(() => document.documentElement.classList.contains("light")))
        await page.getByTitle("Toggle theme").click();
    }
    expect(found).toEqual([]);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("opens a request, expands and collapses a folder and moves a request with the keyboard only", async () => {
    const { page, context, errors } = await openApp(browser, baseUrl);
    const collection = treeItem(page, "A11y collection");
    await collection.waitFor();
    await collection.focus();
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");

    // Expand the collection and the folder with the arrow keys.
    if ((await collection.getAttribute("aria-expanded")) === "true") await page.keyboard.press("ArrowLeft");
    await expect.poll(() => collection.getAttribute("aria-expanded")).toBe("false");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => collection.getAttribute("aria-expanded")).toBe("true");
    await page.keyboard.press("ArrowDown");
    await expect.poll(focused).toBe("A11y folder");
    const folder = treeItem(page, "A11y folder");
    if ((await folder.getAttribute("aria-expanded")) === "true") await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await expect.poll(() => folder.getAttribute("aria-expanded")).toBe("true");
    await page.keyboard.press("ArrowDown");
    await expect.poll(focused).toBe("GET A11y first");

    // Enter opens the request in a tab.
    await page.keyboard.press("Enter");
    await expect.poll(() => page.locator("[data-tab-id]").allInnerTexts()).toContainEqual(
      expect.stringContaining("A11y first"),
    );
    await expect.poll(() => treeItem(page, "GET A11y first").getAttribute("aria-selected")).toBe("true");

    // Alt+Down moves the request below its sibling; the actions menu moves it back up.
    const order = () =>
      page
        .getByRole("treeitem")
        .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")).filter((l) => l?.includes("A11y")));
    await treeItem(page, "GET A11y first").focus();
    await page.keyboard.press("Alt+ArrowDown");
    await expect.poll(order).toEqual(["A11y collection", "A11y folder", "GET A11y second", "GET A11y first"]);
    await treeItem(page, "GET A11y first").focus();
    await page.keyboard.press("Tab");
    await expect.poll(focused).toBe("Actions for request A11y first");
    await page.keyboard.press("Enter");
    const moveUp = page.getByRole("menuitem", { name: "Move up" });
    await moveUp.waitFor();
    await moveUp.focus();
    await page.keyboard.press("Enter");
    await expect.poll(order).toEqual(["A11y collection", "A11y folder", "GET A11y first", "GET A11y second"]);

    // Left from a request goes to its folder; Left again collapses it.
    await treeItem(page, "GET A11y first").focus();
    await page.keyboard.press("ArrowLeft");
    await expect.poll(focused).toBe("A11y folder");
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => folder.getAttribute("aria-expanded")).toBe("false");
    await expect.poll(() => treeItem(page, "GET A11y first").count()).toBe(0);

    expect(errors).toEqual([]);
    await context.close();
  });
});
