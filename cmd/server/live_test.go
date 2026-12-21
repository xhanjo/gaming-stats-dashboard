package main

import (
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/joho/godotenv"
	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
	"github.com/xhanjo/gaming-stats-dashboard/internal/handlers"
	"github.com/xhanjo/gaming-stats-dashboard/internal/storage"
)

type liveHTTP struct {
	client http.Client
	mu     sync.Mutex
	counts map[int]int
}

func (c *liveHTTP) Do(req *http.Request) (*http.Response, error) {
	resp, err := c.client.Do(req)
	c.mu.Lock()
	defer c.mu.Unlock()
	if err != nil {
		c.counts[0]++
	} else {
		c.counts[resp.StatusCode]++
	}
	return resp, err
}

// Opt-in only. A deep scan uses the configured FACEIT quota.
func TestLivePlayer(t *testing.T) {
	name := os.Getenv("FACEIT_LIVE_PLAYER")
	if name == "" {
		t.Skip("set FACEIT_LIVE_PLAYER to run the live browser check")
	}
	t.Chdir("../..")
	env, _ := godotenv.Read()
	key := os.Getenv("FACEIT_API_KEY")
	if key == "" {
		key = env["FACEIT_API_KEY"]
	}
	if key == "" {
		t.Fatal("missing FACEIT_API_KEY")
	}
	db, err := storage.New(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err = db.InitTable(t.Context()); err != nil {
		t.Fatal(err)
	}
	counter := &liveHTTP{client: http.Client{Timeout: 10 * time.Second}, counts: map[int]int{}}
	service := faceit.NewClient(key, faceit.WithHTTPClient(counter))
	r := chi.NewRouter()
	r.Use(localFrontend)
	api := handlers.GetPlayerStats(db, service)
	r.Get("/api/player/{nickname}", func(w http.ResponseWriter, r *http.Request) {
		api(w, r)
		counter.mu.Lock()
		defer counter.mu.Unlock()
		t.Logf("FACEIT limit=%s statuses=%v", r.URL.Query().Get("limit"), counter.counts)
		clear(counter.counts)
	})
	r.Handle("/*", http.FileServer(http.Dir("./frontend")))
	server := httptest.NewUnstartedServer(r)
	defer server.Close()
	var staticURL string
	if os.Getenv("FACEIT_LIVE_SPLIT") == "1" {
		listener, err := net.Listen("tcp4", "127.0.0.1:8080")
		if err != nil {
			t.Fatal(err)
		}
		server.Listener.Close()
		server.Listener = listener
		static := httptest.NewServer(http.FileServer(http.Dir("./frontend")))
		defer static.Close()
		staticURL = static.URL
	}
	server.Start()
	cmd := exec.CommandContext(t.Context(), "node", "tests/live.mjs", server.URL, name, staticURL)
	cmd.Env = append(os.Environ(), "FACEIT_API_KEY=")
	output, err := cmd.CombinedOutput()
	t.Log(string(output))
	if err != nil {
		t.Fatal(err)
	}
}
