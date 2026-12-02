package api

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"
	"github.com/stretchr/testify/require"

	"coursework/internal/testdb"
)

const testPassword = "correct-horse"

var testDatabase *testdb.Database

func TestMain(m *testing.M) {
	os.Exit(runTests(m))
}

func runTests(m *testing.M) int {
	database, err := testdb.Start(context.Background())
	defer database.Terminate()
	if err != nil {
		log.Printf("start test database: %v", err)
		return 1
	}

	testDatabase = database
	return m.Run()
}

type testAPI struct {
	t        *testing.T
	baseURL  string
	pool     *pgxpool.Pool
	reposDir string
}

func newTestAPI(t *testing.T) *testAPI {
	t.Helper()
	pool := testDatabase.NewPool(t)
	reposDir := t.TempDir()

	// Without workers the client only inserts jobs, so analyses stay queued in these tests
	jobs, err := river.NewClient(riverpgxv5.New(pool), &river.Config{})
	require.NoError(t, err)

	server := httptest.NewServer(NewRouter(pool, jobs, reposDir, false, fstest.MapFS{}))
	t.Cleanup(server.Close)

	return &testAPI{t: t, baseURL: server.URL, pool: pool, reposDir: reposDir}
}

type apiClient struct {
	t          *testing.T
	baseURL    string
	httpClient *http.Client
}

type apiResponse struct {
	status int
	body   []byte
}

func (testAPI *testAPI) newClient() *apiClient {
	jar, err := cookiejar.New(nil)
	require.NoError(testAPI.t, err)
	return &apiClient{t: testAPI.t, baseURL: testAPI.baseURL, httpClient: &http.Client{Jar: jar}}
}

func (client *apiClient) call(method, path string, body any) apiResponse {
	client.t.Helper()
	return client.send(client.newRequest(method, path, body))
}

func (client *apiClient) newRequest(method, path string, body any) *http.Request {
	client.t.Helper()
	var requestBody io.Reader
	if body != nil {
		encodedBody, err := json.Marshal(body)
		require.NoError(client.t, err)
		requestBody = bytes.NewReader(encodedBody)
	}

	request, err := http.NewRequest(method, client.baseURL+"/api"+path, requestBody)
	require.NoError(client.t, err)
	request.Header.Set("Content-Type", "application/json")
	return request
}

func (client *apiClient) send(request *http.Request) apiResponse {
	client.t.Helper()
	response, err := client.httpClient.Do(request)
	require.NoError(client.t, err)
	defer func() { _ = response.Body.Close() }()

	body, err := io.ReadAll(response.Body)
	require.NoError(client.t, err)
	return apiResponse{status: response.StatusCode, body: body}
}

func decode[T any](t *testing.T, response apiResponse) T {
	t.Helper()
	var value T
	require.NoError(t, json.Unmarshal(response.body, &value), string(response.body))
	return value
}

func requireError(t *testing.T, response apiResponse, status int, code string) {
	t.Helper()
	require.Equal(t, status, response.status, string(response.body))
	require.Equal(t, code, decode[errorResponse](t, response).Code)
}

func (testAPI *testAPI) register(name, role string, stream *string) *apiClient {
	testAPI.t.Helper()
	client := testAPI.newClient()
	response := client.call(http.MethodPost, "/auth/register", registerRequest{
		Email:       name + "@example.com",
		Password:    testPassword,
		DisplayName: "User " + name,
		Role:        role,
		Stream:      stream,
	})
	require.Equal(testAPI.t, http.StatusCreated, response.status, string(response.body))
	return client
}

func (client *apiClient) addStudent(fullName, stream string) studentOverview {
	client.t.Helper()
	response := client.call(http.MethodPost, "/students", studentInput{
		FullName: fullName,
		Stream:   stream,
		CloneURL: "https://github.com/student/" + fullName + ".git",
	})
	require.Equal(client.t, http.StatusCreated, response.status, string(response.body))
	return decode[studentOverview](client.t, response)
}

func (client *apiClient) listStudentNames(path string) []string {
	client.t.Helper()
	response := client.call(http.MethodGet, path, nil)
	require.Equal(client.t, http.StatusOK, response.status, string(response.body))

	names := []string{}
	for _, student := range decode[[]studentOverview](client.t, response) {
		names = append(names, student.FullName)
	}
	return names
}

func streamOf(stream string) *string {
	return &stream
}

func TestRegisterValidatesInput(t *testing.T) {
	testAPI := newTestAPI(t)
	valid := registerRequest{Email: "anna.k@example.com", Password: testPassword, DisplayName: "Anna", Role: roleSupervisor}

	testCases := map[string]func(request *registerRequest){
		"email without at sign":      func(request *registerRequest) { request.Email = "anna.example.com" },
		"email with display name":    func(request *registerRequest) { request.Email = "anna <anna@example.com>" },
		"email over length limit":    func(request *registerRequest) { request.Email = strings.Repeat("a", 250) + "@example.com" },
		"short password":             func(request *registerRequest) { request.Password = "1234567" },
		"password over bcrypt limit": func(request *registerRequest) { request.Password = string(make([]byte, 73)) },
		"empty display name":         func(request *registerRequest) { request.DisplayName = "" },
		"display name of spaces":     func(request *registerRequest) { request.DisplayName = "   " },
		"unknown role":               func(request *registerRequest) { request.Role = "admin" },
		"coordinator without stream": func(request *registerRequest) { request.Role = roleCoordinator },
		"supervisor with stream":     func(request *registerRequest) { request.Stream = streamOf("bachelor") },
		"unknown stream": func(request *registerRequest) {
			request.Role = roleCoordinator
			request.Stream = streamOf("phd")
		},
	}
	for name, breakRequest := range testCases {
		request := valid
		breakRequest(&request)
		response := testAPI.newClient().call(http.MethodPost, "/auth/register", request)
		require.Equal(t, http.StatusBadRequest, response.status, name)
		require.Equal(t, "invalid_input", decode[errorResponse](t, response).Code, name)
	}

	response := testAPI.newClient().call(http.MethodPost, "/auth/register", "not an object")
	requireError(t, response, http.StatusBadRequest, "bad_request")
}

func TestRegisterSignsInAndRejectsTakenEmail(t *testing.T) {
	testAPI := newTestAPI(t)
	coordinator := testAPI.register("coord", roleCoordinator, streamOf("master"))

	response := coordinator.call(http.MethodGet, "/auth/me", nil)
	require.Equal(t, http.StatusOK, response.status)
	me := decode[user](t, response)
	require.Equal(t, "coord@example.com", me.Email)
	require.Equal(t, roleCoordinator, me.Role)
	require.Equal(t, streamOf("master"), me.Stream)
	require.NotContains(t, string(response.body), "password")

	response = testAPI.newClient().call(http.MethodPost, "/auth/register", registerRequest{
		Email: " Coord@Example.com ", Password: testPassword, DisplayName: "Other", Role: roleSupervisor,
	})
	requireError(t, response, http.StatusConflict, "email_taken")
}

func TestLoginAndLogout(t *testing.T) {
	testAPI := newTestAPI(t)
	testAPI.register("anna", roleSupervisor, nil)
	client := testAPI.newClient()

	requireError(t, client.call(http.MethodGet, "/auth/me", nil), http.StatusUnauthorized, "unauthorized")
	requireError(t, client.call(http.MethodGet, "/students", nil), http.StatusUnauthorized, "unauthorized")

	wrongPassword := loginRequest{Email: "anna@example.com", Password: "wrong-password"}
	requireError(t, client.call(http.MethodPost, "/auth/login", wrongPassword), http.StatusUnauthorized, "invalid_credentials")
	unknownEmail := loginRequest{Email: "nobody@example.com", Password: testPassword}
	requireError(t, client.call(http.MethodPost, "/auth/login", unknownEmail), http.StatusUnauthorized, "invalid_credentials")

	response := client.call(http.MethodPost, "/auth/login", loginRequest{Email: "ANNA@example.com", Password: testPassword})
	require.Equal(t, http.StatusOK, response.status, string(response.body))
	require.Equal(t, "anna@example.com", decode[user](t, response).Email)
	require.Equal(t, http.StatusOK, client.call(http.MethodGet, "/auth/me", nil).status)

	require.Equal(t, http.StatusNoContent, client.call(http.MethodPost, "/auth/logout", nil).status)
	requireError(t, client.call(http.MethodGet, "/auth/me", nil), http.StatusUnauthorized, "unauthorized")
}

func TestStudentListsAreScopedByRole(t *testing.T) {
	testAPI := newTestAPI(t)
	anna := testAPI.register("anna", roleSupervisor, nil)
	boris := testAPI.register("boris", roleSupervisor, nil)
	bachelorCoordinator := testAPI.register("bachelors", roleCoordinator, streamOf("bachelor"))
	masterCoordinator := testAPI.register("masters", roleCoordinator, streamOf("master"))
	repoManager := testAPI.register("manager", roleRepoManager, nil)

	anna.addStudent("Alice", "bachelor")
	anna.addStudent("Bob", "master")
	boris.addStudent("Carol", "bachelor")

	require.Equal(t, []string{"Alice", "Bob"}, anna.listStudentNames("/students"))
	require.Equal(t, []string{"Carol"}, boris.listStudentNames("/students"))
	require.Equal(t, []string{"Alice", "Carol"}, bachelorCoordinator.listStudentNames("/students"))
	require.Equal(t, []string{"Bob"}, masterCoordinator.listStudentNames("/students"))
	require.Equal(t, []string{"Alice", "Bob", "Carol"}, repoManager.listStudentNames("/students"))

	require.Equal(t, []string{"Bob"}, anna.listStudentNames("/students?stream=master"))
	require.Equal(t, []string{"Alice", "Carol"}, repoManager.listStudentNames("/students?stream=bachelor"))
	requireError(t, repoManager.call(http.MethodGet, "/students?stream=phd", nil), http.StatusBadRequest, "invalid_input")
}

func TestStudentsAreSortedByUkrainianAlphabet(t *testing.T) {
	testAPI := newTestAPI(t)
	anna := testAPI.register("anna", roleSupervisor, nil)
	for _, fullName := range []string{"Ярема", "Ґудзь", "Іваненко", "Євтушенко", "Андрієнко"} {
		anna.addStudent(fullName, "bachelor")
	}

	require.Equal(t, []string{"Андрієнко", "Ґудзь", "Євтушенко", "Іваненко", "Ярема"}, anna.listStudentNames("/students"))
}

func TestStudentOverviewFields(t *testing.T) {
	testAPI := newTestAPI(t)
	anna := testAPI.register("anna", roleSupervisor, nil)
	repoManager := testAPI.register("manager", roleRepoManager, nil)
	created := anna.addStudent("Alice", "bachelor")

	require.Equal(t, "Alice", created.FullName)
	require.Equal(t, "bachelor", created.Stream)
	require.Equal(t, "User anna", created.SupervisorName)
	require.True(t, created.CanEdit)
	require.Equal(t, created.ID, created.Repository.StudentID)
	require.Equal(t, "https://github.com/student/Alice.git", created.Repository.CloneURL)
	require.Equal(t, "never", created.Repository.Status)
	require.Nil(t, created.Repository.LastCommitAt)

	response := repoManager.call(http.MethodGet, fmt.Sprintf("/students/%d", created.ID), nil)
	require.Equal(t, http.StatusOK, response.status)
	require.False(t, decode[studentOverview](t, response).CanEdit)
}

func TestForeignStudentAnswersNotFound(t *testing.T) {
	testAPI := newTestAPI(t)
	anna := testAPI.register("anna", roleSupervisor, nil)
	boris := testAPI.register("boris", roleSupervisor, nil)
	masterCoordinator := testAPI.register("masters", roleCoordinator, streamOf("master"))
	bachelorCoordinator := testAPI.register("bachelors", roleCoordinator, streamOf("bachelor"))
	student := anna.addStudent("Alice", "bachelor")
	studentPath := fmt.Sprintf("/students/%d", student.ID)
	update := studentInput{FullName: "Changed", Stream: "master", CloneURL: "git@github.com:other/repo.git"}

	requireError(t, boris.call(http.MethodGet, studentPath, nil), http.StatusNotFound, "not_found")
	requireError(t, boris.call(http.MethodPut, studentPath, update), http.StatusNotFound, "not_found")
	requireError(t, boris.call(http.MethodDelete, studentPath, nil), http.StatusNotFound, "not_found")
	requireError(t, masterCoordinator.call(http.MethodGet, studentPath, nil), http.StatusNotFound, "not_found")
	requireError(t, anna.call(http.MethodGet, "/students/999999", nil), http.StatusNotFound, "not_found")
	requireError(t, anna.call(http.MethodGet, "/students/abc", nil), http.StatusNotFound, "not_found")

	// A coordinator sees the student of their stream but cannot change it.
	require.Equal(t, http.StatusOK, bachelorCoordinator.call(http.MethodGet, studentPath, nil).status)
	requireError(t, bachelorCoordinator.call(http.MethodPut, studentPath, update), http.StatusNotFound, "not_found")
	requireError(t, bachelorCoordinator.call(http.MethodDelete, studentPath, nil), http.StatusNotFound, "not_found")

	response := anna.call(http.MethodGet, studentPath, nil)
	require.Equal(t, http.StatusOK, response.status)
	require.Equal(t, "Alice", decode[studentOverview](t, response).FullName)
}

func newStudentFor(supervisorID *int64, fullName, stream string) newStudentInput {
	return newStudentInput{
		studentInput: studentInput{FullName: fullName, Stream: stream, CloneURL: "https://github.com/student/" + fullName + ".git"},
		SupervisorID: supervisorID,
	}
}

func (client *apiClient) currentUserID() int64 {
	client.t.Helper()
	response := client.call(http.MethodGet, "/auth/me", nil)
	require.Equal(client.t, http.StatusOK, response.status, string(response.body))
	return decode[user](client.t, response).ID
}

func TestCoordinatorsAndRepoManagersAddStudentsForSupervisors(t *testing.T) {
	testAPI := newTestAPI(t)
	anna := testAPI.register("anna", roleSupervisor, nil)
	annaID := anna.currentUserID()
	coordinator := testAPI.register("bachelors", roleCoordinator, streamOf("bachelor"))
	repoManager := testAPI.register("manager", roleRepoManager, nil)

	response := coordinator.call(http.MethodPost, "/students", newStudentFor(&annaID, "Alice", "bachelor"))
	require.Equal(t, http.StatusCreated, response.status, string(response.body))
	alice := decode[studentOverview](t, response)
	require.Equal(t, "User anna", alice.SupervisorName)
	require.False(t, alice.CanEdit)

	response = repoManager.call(http.MethodPost, "/students", newStudentFor(&annaID, "Bob", "master"))
	require.Equal(t, http.StatusCreated, response.status, string(response.body))

	require.Equal(t, []string{"Alice", "Bob"}, anna.listStudentNames("/students"))
	update := newStudentFor(nil, "Alice", "bachelor").studentInput
	requireError(t, coordinator.call(http.MethodPut, fmt.Sprintf("/students/%d", alice.ID), update), http.StatusNotFound, "not_found")
}

func TestNewStudentSupervisorRules(t *testing.T) {
	testAPI := newTestAPI(t)
	anna := testAPI.register("anna", roleSupervisor, nil)
	annaID := anna.currentUserID()
	boris := testAPI.register("boris", roleSupervisor, nil)
	borisID := boris.currentUserID()
	coordinator := testAPI.register("bachelors", roleCoordinator, streamOf("bachelor"))
	coordinatorID := coordinator.currentUserID()
	repoManager := testAPI.register("manager", roleRepoManager, nil)
	missingUserID := int64(999999)

	requireError(t, anna.call(http.MethodPost, "/students", newStudentFor(&borisID, "Alice", "bachelor")), http.StatusBadRequest, "invalid_input")
	requireError(t, repoManager.call(http.MethodPost, "/students", newStudentFor(nil, "Alice", "bachelor")), http.StatusBadRequest, "invalid_input")
	requireError(t, repoManager.call(http.MethodPost, "/students", newStudentFor(&coordinatorID, "Alice", "bachelor")), http.StatusBadRequest, "invalid_input")
	requireError(t, repoManager.call(http.MethodPost, "/students", newStudentFor(&missingUserID, "Alice", "bachelor")), http.StatusBadRequest, "invalid_input")
	requireError(t, coordinator.call(http.MethodPost, "/students", newStudentFor(&annaID, "Alice", "master")), http.StatusForbidden, "forbidden")
	require.Empty(t, repoManager.listStudentNames("/students"))

	// A supervisor may still name themselves explicitly.
	response := anna.call(http.MethodPost, "/students", newStudentFor(&annaID, "Alice", "bachelor"))
	require.Equal(t, http.StatusCreated, response.status, string(response.body))
	require.True(t, decode[studentOverview](t, response).CanEdit)
}

func TestListSupervisors(t *testing.T) {
	testAPI := newTestAPI(t)
	boris := testAPI.register("boris", roleSupervisor, nil)
	anna := testAPI.register("anna", roleSupervisor, nil)
	coordinator := testAPI.register("bachelors", roleCoordinator, streamOf("bachelor"))
	repoManager := testAPI.register("manager", roleRepoManager, nil)

	for _, client := range []*apiClient{coordinator, repoManager} {
		response := client.call(http.MethodGet, "/supervisors", nil)
		require.Equal(t, http.StatusOK, response.status, string(response.body))
		require.Equal(t, []supervisorOption{
			{ID: anna.currentUserID(), DisplayName: "User anna"},
			{ID: boris.currentUserID(), DisplayName: "User boris"},
		}, decode[[]supervisorOption](t, response))
	}
	requireError(t, anna.call(http.MethodGet, "/supervisors", nil), http.StatusForbidden, "forbidden")
}

func TestStudentInputValidation(t *testing.T) {
	testAPI := newTestAPI(t)
	anna := testAPI.register("anna", roleSupervisor, nil)

	validCloneURLs := []string{
		"https://github.com/student/thesis.git",
		"http://git.example.com/thesis",
		"git://example.com/thesis.git",
		"git@github.com:student/thesis.git",
	}
	for _, cloneURL := range validCloneURLs {
		input := studentInput{FullName: "Alice", Stream: "bachelor", CloneURL: cloneURL}
		require.Equal(t, http.StatusCreated, anna.call(http.MethodPost, "/students", input).status, cloneURL)
	}

	invalidInputs := []studentInput{
		{FullName: "", Stream: "bachelor", CloneURL: "https://github.com/a/b.git"},
		{FullName: "   ", Stream: "bachelor", CloneURL: "https://github.com/a/b.git"},
		{FullName: "Alice", Stream: "phd", CloneURL: "https://github.com/a/b.git"},
		{FullName: "Alice", Stream: "bachelor", CloneURL: "ftp://example.com/a.git"},
		{FullName: "Alice", Stream: "bachelor", CloneURL: "https://github.com"},
		{FullName: "Alice", Stream: "bachelor", CloneURL: "/home/student/repo"},
		{FullName: "Alice", Stream: "bachelor", CloneURL: ""},
		{FullName: "Alice", Stream: "bachelor", CloneURL: "https://user:token@github.com/a/b.git"},
		{FullName: "Alice", Stream: "bachelor", CloneURL: "https://token@github.com/a/b.git"},
	}
	student := anna.addStudent("Bob", "bachelor")
	studentPath := fmt.Sprintf("/students/%d", student.ID)
	for _, input := range invalidInputs {
		requireError(t, anna.call(http.MethodPost, "/students", input), http.StatusBadRequest, "invalid_input")
		requireError(t, anna.call(http.MethodPut, studentPath, input), http.StatusBadRequest, "invalid_input")
	}
}

func TestStudentFullNameIsTrimmed(t *testing.T) {
	testAPI := newTestAPI(t)
	anna := testAPI.register("anna", roleSupervisor, nil)
	input := studentInput{FullName: "  Alice Smith  ", Stream: "bachelor", CloneURL: "https://github.com/a/b.git"}

	response := anna.call(http.MethodPost, "/students", input)
	require.Equal(t, http.StatusCreated, response.status, string(response.body))
	created := decode[studentOverview](t, response)
	require.Equal(t, "Alice Smith", created.FullName)

	input.FullName = "  Alice Brown  "
	response = anna.call(http.MethodPut, fmt.Sprintf("/students/%d", created.ID), input)
	require.Equal(t, http.StatusOK, response.status, string(response.body))
	require.Equal(t, "Alice Brown", decode[studentOverview](t, response).FullName)
}

func TestUpdateStudentResetsAnalysisOnlyWhenCloneURLChanges(t *testing.T) {
	testAPI := newTestAPI(t)
	anna := testAPI.register("anna", roleSupervisor, nil)
	student := anna.addStudent("Alice", "bachelor")
	studentPath := fmt.Sprintf("/students/%d", student.ID)
	testAPI.fakeFinishedAnalysis(student.Repository.ID)

	sameURL := studentInput{FullName: "Alice Smith", Stream: "master", CloneURL: student.Repository.CloneURL}
	response := anna.call(http.MethodPut, studentPath, sameURL)
	require.Equal(t, http.StatusOK, response.status, string(response.body))
	updated := decode[studentOverview](t, response)
	require.Equal(t, "Alice Smith", updated.FullName)
	require.Equal(t, "master", updated.Stream)
	require.Equal(t, "done", updated.Repository.Status)
	require.Equal(t, 1, testAPI.countRows("commits", student.Repository.ID))

	newURL := studentInput{FullName: "Alice Smith", Stream: "master", CloneURL: "git@gitlab.com:alice/thesis.git"}
	response = anna.call(http.MethodPut, studentPath, newURL)
	require.Equal(t, http.StatusOK, response.status, string(response.body))
	updated = decode[studentOverview](t, response)
	require.Equal(t, "git@gitlab.com:alice/thesis.git", updated.Repository.CloneURL)
	require.Equal(t, "never", updated.Repository.Status)
	require.Nil(t, updated.Repository.DefaultBranch)
	require.Nil(t, updated.Repository.LastCommitAt)
	for _, table := range []string{"commits", "file_changes", "snapshot_files", "rapid_series"} {
		require.Zero(t, testAPI.countRows(table, student.Repository.ID), table)
	}
}

func TestDeleteStudent(t *testing.T) {
	testAPI := newTestAPI(t)
	anna := testAPI.register("anna", roleSupervisor, nil)
	student := anna.addStudent("Alice", "bachelor")
	studentPath := fmt.Sprintf("/students/%d", student.ID)

	require.Equal(t, http.StatusNoContent, anna.call(http.MethodDelete, studentPath, nil).status)
	requireError(t, anna.call(http.MethodGet, studentPath, nil), http.StatusNotFound, "not_found")
	requireError(t, anna.call(http.MethodDelete, studentPath, nil), http.StatusNotFound, "not_found")
	require.Zero(t, testAPI.countRows("repositories", student.Repository.ID))
}

func TestCrossOriginMutationIsRejected(t *testing.T) {
	testAPI := newTestAPI(t)
	anna := testAPI.register("anna", roleSupervisor, nil)
	input := studentInput{FullName: "Alice", Stream: "bachelor", CloneURL: "https://github.com/a/b.git"}

	crossSiteRequest := anna.newRequest(http.MethodPost, "/students", input)
	crossSiteRequest.Header.Set("Sec-Fetch-Site", "cross-site")
	require.Equal(t, http.StatusForbidden, anna.send(crossSiteRequest).status)

	foreignOriginRequest := anna.newRequest(http.MethodPost, "/students", input)
	foreignOriginRequest.Header.Set("Origin", "https://evil.example")
	require.Equal(t, http.StatusForbidden, anna.send(foreignOriginRequest).status)

	sameOriginRequest := anna.newRequest(http.MethodPost, "/students", input)
	sameOriginRequest.Header.Set("Sec-Fetch-Site", "same-origin")
	require.Equal(t, http.StatusCreated, anna.send(sameOriginRequest).status)
	require.Equal(t, []string{"Alice"}, anna.listStudentNames("/students"))
}

func (testAPI *testAPI) fakeFinishedAnalysis(repositoryID int64) {
	testAPI.t.Helper()
	const sha = "0123456789abcdef0123456789abcdef01234567"
	statements := []string{
		`UPDATE repositories SET status = 'done', default_branch = 'main', last_analyzed_head = '` + sha + `',
			last_commit_at = now(), analysis_finished_at = now() WHERE id = $1`,
		`INSERT INTO commits (repository_id, sha, author_name, author_email, authored_at, committed_at, message, is_merge, lines_added, lines_deleted)
			VALUES ($1, '` + sha + `', 'Alice', 'alice@example.com', now(), now(), 'Initial commit', false, 3, 0)`,
		`INSERT INTO file_changes (repository_id, sha, path, lines_added, lines_deleted, is_binary)
			VALUES ($1, '` + sha + `', 'main.go', 3, 0, false)`,
		`INSERT INTO snapshot_files (repository_id, path, size_bytes, is_binary, category, code_lines, comment_lines)
			VALUES ($1, 'main.go', 30, false, 'code', 3, 0)`,
		`INSERT INTO rapid_series (repository_id, commit_shas, started_at, ended_at)
			VALUES ($1, ARRAY['` + sha + `', '` + sha + `', '` + sha + `'], now(), now())`,
	}
	for _, statement := range statements {
		_, err := testAPI.pool.Exec(testAPI.t.Context(), statement, repositoryID)
		require.NoError(testAPI.t, err)
	}
}

func (testAPI *testAPI) countRows(table string, repositoryID int64) int {
	testAPI.t.Helper()
	idColumn := "repository_id"
	if table == "repositories" {
		idColumn = "id"
	}

	var count int
	query := fmt.Sprintf("SELECT count(*) FROM %s WHERE %s = $1", table, idColumn)
	require.NoError(testAPI.t, testAPI.pool.QueryRow(testAPI.t.Context(), query, repositoryID).Scan(&count))
	return count
}
