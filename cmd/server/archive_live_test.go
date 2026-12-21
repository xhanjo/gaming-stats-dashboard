package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"testing"
	"time"

	"github.com/joho/godotenv"
	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
	"github.com/xhanjo/gaming-stats-dashboard/internal/storage"
)

// Explicit opt-in. Only the temporary backup is opened by the dashboard.
func TestArchiveBrowser(t *testing.T) {
	name := os.Getenv("FACEIT_ARCHIVE_PLAYER")
	if name == "" {
		t.Skip("set FACEIT_ARCHIVE_PLAYER to verify a local archive copy")
	}
	t.Chdir("../..")
	env, _ := godotenv.Read()
	key := os.Getenv("FACEIT_API_KEY")
	if key == "" {
		key = env["FACEIT_API_KEY"]
	}
	if key == "" {
		t.Fatal("missing API key")
	}
	path := filepath.Join(t.TempDir(), "copy.db")
	run := func(t *testing.T, args ...string) {
		t.Helper()
		cmd := exec.CommandContext(t.Context(), "node", args...)
		cmd.Env = append(os.Environ(), "FACEIT_API_KEY=")
		out, err := cmd.CombinedOutput()
		t.Log(string(out))
		if err != nil {
			t.Fatal(err)
		}
	}
	run(t, "--input-type=module", "-e", `
        import { DatabaseSync, backup } from 'node:sqlite';
        const source = new DatabaseSync('stats.db',{readOnly:true});
        try { await backup(source,process.argv[1]); } finally { source.close(); }
    `, path)
	minSize := 201
	for _, phase := range []string{"refresh", "restart"} {
		t.Run(phase, func(t *testing.T) {
			db, err := storage.New(path)
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			if err = db.InitTable(t.Context()); err != nil {
				t.Fatal(err)
			}
			profile, err := db.GetPlayer(t.Context(), name)
			if err != nil || profile == nil || profile.Recent == nil {
				t.Fatal("missing archive", err)
			}
			initial := profile.Recent.MatchHistory
			if len(initial) < minSize {
				t.Fatalf("need at least %d archived matches, got %d", minSize, len(initial))
			}
			counter := &liveHTTP{client: http.Client{Timeout: 10 * time.Second}, counts: map[int]int{}}
			server := httptest.NewServer(newRouter(db, faceit.NewClient(key, faceit.WithHTTPClient(counter)), false))
			defer server.Close()
			run(t, "tests/archive.mjs", server.URL, name, strconv.Itoa(len(initial)), phase)
			saved, err := db.GetPlayer(t.Context(), name)
			if err != nil || saved == nil || saved.Recent == nil {
				t.Fatal("missing saved archive", err)
			}
			ids := map[string]bool{}
			for _, m := range saved.Recent.MatchHistory {
				ids[m.MatchId] = true
			}
			if len(ids) != len(saved.Recent.MatchHistory) {
				t.Fatal("duplicate matches")
			}
			if len(ids) < faceit.MaxHistorySize {
				for _, m := range initial {
					if !ids[m.MatchId] {
						t.Fatal("lost archived match")
					}
				}
			}
			minSize = len(ids)
			counter.mu.Lock()
			defer counter.mu.Unlock()
			t.Log("FACEIT statuses", counter.counts)
			if phase == "restart" && len(counter.counts) > 0 {
				t.Fatal("cache missed after restart")
			}
		})
		if t.Failed() {
			break
		}
	}
}
