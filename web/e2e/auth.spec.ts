import { test, expect } from "@playwright/test";

test.use({
  viewport: {
    height: 800,
    width: 1280,
  },
});

test("вхід із хибним і правильним паролем та вихід", async ({ page }) => {
  await page.goto("http://localhost:8090/login");
  await expect(page.getByText("Вхід до Commit Radar")).toBeVisible();
  await page.getByRole("textbox", { name: "Електронна пошта" }).click();
  await page
    .getByRole("textbox", { name: "Електронна пошта" })
    .fill("supervisor@e2e.test");
  await page.getByRole("textbox", { name: "Пароль" }).click();
  await page.getByRole("textbox", { name: "Пароль" }).fill("wrong-password");
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "wrong email or password",
  );
  await page.getByRole("textbox", { name: "Пароль" }).click();
  await page.getByRole("textbox", { name: "Пароль" }).press("ControlOrMeta+a");
  await page.getByRole("textbox", { name: "Пароль" }).fill("e2e-password");
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page.getByRole("banner")).toContainText("Керівник");
  await page.getByRole("button", { name: "Вийти" }).click();
  await expect(page.getByText("Вхід до Commit Radar")).toBeVisible();
});
