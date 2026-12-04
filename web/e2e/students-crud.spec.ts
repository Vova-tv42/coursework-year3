import { test, expect } from "@playwright/test";

test.use({
  viewport: {
    height: 800,
    width: 1280,
  },
});

test("перевірка адреси, додавання і видалення студента", async ({ page }) => {
  await page.goto("http://localhost:8090/login");
  await page.getByRole("textbox", { name: "Електронна пошта" }).click();
  await page
    .getByRole("textbox", { name: "Електронна пошта" })
    .fill("supervisor@e2e.test");
  await page.getByRole("textbox", { name: "Пароль" }).click();
  await page.getByRole("textbox", { name: "Пароль" }).fill("e2e-password");
  await page.getByRole("button", { name: "Увійти" }).click();
  await page.getByRole("button", { name: "Додати студента" }).click();
  await expect(
    page.getByRole("heading", { name: "Додати студента" }),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "ПІБ" }).click();
  await page.getByRole("textbox", { name: "ПІБ" }).fill("E2E перевірка");
  await page.getByRole("combobox", { name: "Потік" }).click();
  await page.getByRole("option", { name: "Магістр" }).click();
  await page.getByRole("textbox", { name: "Адреса для клонування" }).click();
  await page
    .getByRole("textbox", { name: "Адреса для клонування" })
    .fill("github.com/user/thesis");
  await page.getByRole("button", { name: "Додати" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "clone URL must be an http(s):// or git:// URL, or git@host:path",
  );
  await page.getByRole("textbox", { name: "Адреса для клонування" }).click();
  await page
    .getByRole("textbox", { name: "Адреса для клонування" })
    .press("ControlOrMeta+a");
  await page
    .getByRole("textbox", { name: "Адреса для клонування" })
    .fill(" https://github.com/user/thesis");
  await page.getByRole("button", { name: "Додати" }).click();
  await expect(page.getByRole("listitem")).toContainText("Студента додано");
  await expect(page.getByRole("cell", { name: "E2E перевірка" })).toBeVisible();
  await page
    .getByRole("row")
    .filter({ hasText: "E2E перевірка" })
    .getByRole("button", { name: "Дії зі студентом" })
    .click();
  await page.getByRole("menuitem", { name: "Видалити" }).click();
  await expect(page.getByRole("alertdialog")).toContainText(
    "Видалити E2E перевірка?",
  );
  await page.getByRole("button", { name: "Видалити" }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Студента видалено" }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "E2E перевірка" }),
  ).not.toBeVisible();
});
