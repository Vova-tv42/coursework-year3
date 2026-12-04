import {
  expect,
  test as setup,
  type APIRequestContext,
} from "@playwright/test";

const password = "e2e-password";

const supervisor = {
  email: "supervisor@e2e.test",
  displayName: "E2E керівник",
  password,
  role: "supervisor",
  stream: null,
};

const coordinator = {
  email: "coordinator@e2e.test",
  displayName: "E2E координатор",
  password,
  role: "coordinator",
  stream: "bachelor",
};

// Repositories come from cmd/fixturegen, served by the fixtures service of docker-compose.e2e.yml
const students = [
  {
    fullName: "повний допуск",
    stream: "bachelor",
    cloneUrl: "git://fixtures/checklist_complete",
  },
  {
    fullName: "без записки",
    stream: "bachelor",
    cloneUrl: "git://fixtures/checklist_missing_note",
  },
  { fullName: "магістр", stream: "master", cloneUrl: "git://fixtures/sizes" },
];

async function analyzeRepository(
  request: APIRequestContext,
  repositoryId: number,
) {
  await expect(
    await request.post(`/api/repos/${repositoryId}/analyze`),
  ).toBeOK();

  await expect
    .poll(
      async () => {
        const response = await request.get(`/api/repos/${repositoryId}`);
        const repository = await response.json();
        return repository.status;
      },
      { timeout: 60_000 },
    )
    .toBe("done");
}

setup("seed accounts and analyzed students", async ({ request }) => {
  const signIn = await request.post("/api/auth/login", {
    data: { email: supervisor.email, password },
  });
  // UI mode runs this setup again on the same stack
  const isAlreadySeeded = signIn.ok();
  if (isAlreadySeeded) return;

  await expect(
    await request.post("/api/auth/register", { data: supervisor }),
  ).toBeOK();

  for (const student of students) {
    const created = await request.post("/api/students", { data: student });
    await expect(created).toBeOK();
    const { repository } = await created.json();
    await analyzeRepository(request, repository.id);
  }

  // Registration signs in as the new user, so the coordinator goes last
  await expect(
    await request.post("/api/auth/register", { data: coordinator }),
  ).toBeOK();
});
