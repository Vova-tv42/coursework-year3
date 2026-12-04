import { test, expect } from "@playwright/test";

test.use({
  viewport: {
    height: 800,
    width: 1280,
  },
});

test("координатор не бачить студентів іншого потоку", async ({ page }) => {
  await page.goto("http://localhost:8090/login");
  await expect(page.getByText("Вхід до Commit Radar")).toBeVisible();
  await page.getByRole("textbox", { name: "Електронна пошта" }).click();
  await page
    .getByRole("textbox", { name: "Електронна пошта" })
    .fill("coordinator@e2e.test");
  await page.getByRole("textbox", { name: "Пароль" }).click();
  await page.getByRole("textbox", { name: "Пароль" }).fill("e2e-password");
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page.getByRole("link", { name: "повний допуск" })).toBeVisible();
  await expect(page.getByRole("link", { name: "без записки" })).toBeVisible();
  await expect(page.getByRole("link", { name: "магістр" })).not.toBeVisible();
  await page.goto("http://localhost:8090/students/3");
  await expect(
    page.getByText(
      "Сторінку не знайденоЦя сторінка не існує або у вас немає до неї доступу.До списк",
    ),
  ).toBeVisible();
  await expect(page.getByRole("main")).toContainText(
    "Ця сторінка не існує або у вас немає до неї доступу.",
  );
  await page.getByRole("link", { name: "До списку студентів" }).click();
  await expect(page.getByRole("main").getByText("Студенти")).toBeVisible();
});
