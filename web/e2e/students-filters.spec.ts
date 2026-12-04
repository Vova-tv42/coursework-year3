import { test, expect } from "@playwright/test";

test.use({
  viewport: {
    height: 800,
    width: 1280,
  },
});

test("фільтри списку за потоком і допуском", async ({ page }) => {
  await page.goto("http://localhost:8090/login");
  await page.getByRole("textbox", { name: "Електронна пошта" }).click();
  await page
    .getByRole("textbox", { name: "Електронна пошта" })
    .fill("supervisor@e2e.test");
  await page.getByRole("textbox", { name: "Пароль" }).click();
  await page.getByRole("textbox", { name: "Пароль" }).fill("e2e-password");
  await page.getByRole("button", { name: "Увійти" }).click();
  await page.getByRole("combobox", { name: "Фільтр за потоком" }).click();
  await page.getByRole("option", { name: "Магістр" }).click();
  await expect(
    page.getByRole("cell", { name: "магістр", exact: true }),
  ).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("combobox", { name: "Фільтр за потоком" }).click();
  await page.getByRole("option", { name: "Усі потоки" }).click();
  await page.getByRole("combobox", { name: "Фільтр за допуском" }).click();
  await page.getByRole("option", { name: "Допущено", exact: true }).click();
  await expect(page.getByRole("cell", { name: "повний допуск" })).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("combobox", { name: "Фільтр за допуском" }).click();
  await page.getByRole("option", { name: "Не допущено" }).click();
  await expect(page.getByRole("cell", { name: "без записки" })).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "магістр", exact: true }),
  ).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(2);
});
