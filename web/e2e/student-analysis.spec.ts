import { test, expect } from "@playwright/test";

test.use({
  viewport: {
    height: 800,
    width: 1280,
  },
});

test("аналіз репозиторію і перегляд результатів до сторінки коміту", async ({
  page,
}) => {
  await page.goto("http://localhost:8090/login");
  await page.getByRole("textbox", { name: "Електронна пошта" }).click();
  await page
    .getByRole("textbox", { name: "Електронна пошта" })
    .fill("supervisor@e2e.test");
  await page.getByRole("textbox", { name: "Пароль" }).click();
  await page.getByRole("textbox", { name: "Пароль" }).fill("e2e-password");
  await page.getByRole("button", { name: "Увійти" }).click();
  await page.getByRole("link", { name: "повний допуск" }).click();
  await page.getByRole("button", { name: "Аналізувати" }).click();
  await expect(page.getByRole("main")).toContainText("Готово");
  await page.getByRole("tab", { name: "Допуск" }).click();
  await expect(page.locator("tbody")).toContainText("Пояснювальна записка");
  await page.getByRole("tabpanel", { name: "Допуск" }).click();
  await expect(page.locator("tbody")).toContainText("Знайдено");
  await expect(page.getByRole("tabpanel", { name: "Допуск" })).toContainText(
    "Допущено",
  );
  await page.getByRole("tab", { name: "Статистика коду" }).click();
  await expect(page.getByText("Рядки коду")).toBeVisible();
  await page.getByRole("tab", { name: "Файли" }).click();
  await page.getByRole("button", { name: "README.md" }).click();
  await page.getByRole("link", { name: "f004e5e" }).click();
  await expect(page.getByText("Змінені файли")).toBeVisible();
  await expect(page.getByText("Зміни")).toBeVisible();
  await expect(page.getByRole("main")).toContainText("README.md");
});
