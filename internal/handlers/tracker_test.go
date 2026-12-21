package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"sync/atomic"
	"testing"

	"github.com/joho/godotenv"
	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
	"github.com/xhanjo/gaming-stats-dashboard/internal/storage"
)

func TestTracker(t *testing.T) {
	ctx := t.Context()
	db, err := storage.New(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err = db.InitTable(ctx); err != nil {
		t.Fatal(err)
	}
	var count atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := count.Add(1)
		switch r.URL.Path {
		case "/players", "/players/p":
			if n == 3 {
				http.NotFound(w, r)
				return
			}
			if n > 1 && r.URL.Path == "/players" {
				t.Error("nickname reused")
			}
			_, _ = w.Write([]byte(`{"player_id":"p","nickname":"renamed","games":{"cs2":{"faceit_elo":1522}}}`))
		case "/players/p/history":
			id := "old"
			if n >= 6 {
				id = "new"
			}
			json.NewEncoder(w).Encode(faceit.MatchHistoryResponse{Items: []faceit.MatchHistoryItem{{MatchID: id, Status: "finished", FinishedAt: 100}}})
		default:
			t.Errorf("unexpected path %s", r.URL.Path)
		}
	}))
	defer srv.Close()
	tr := tracker{client: faceit.NewClient("test", faceit.WithBaseURL(srv.URL)), store: db, nickname: "a"}
	if tr.check(ctx) == nil {
		t.Fatal("expected profile failure")
	}
	for _, want := range []string{"", "new", "new"} {
		if err := tr.check(ctx); err != nil || tr.lastMatch != want {
			t.Fatal(err, tr.lastMatch)
		}
	}
	ms := []faceit.PlayerMatchStats{{MatchId: "old"}, {MatchId: "new"}}
	if err := db.AttachObservations(ctx, "p", ms); err != nil || ms[0].Observation != nil || ms[1].Observation == nil || count.Load() != 10 {
		t.Fatal(err, count.Load())
	}
}

func TestLiveTracker(t *testing.T) {
	name := os.Getenv("FACEIT_LIVE_PLAYER")
	if name == "" {
		t.Skip("requires FACEIT_LIVE_PLAYER")
	}
	env, _ := godotenv.Read("../../.env")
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
	ctx := t.Context()
	if err = db.InitTable(ctx); err != nil {
		t.Fatal(err)
	}
	tr := tracker{client: faceit.NewClient(key), store: db, nickname: name}
	if err = tr.check(ctx); err != nil {
		t.Fatal(err)
	}
	if tr.lastMatch == "" {
		t.Skip("no eligible finished game")
	}
	ms := []faceit.PlayerMatchStats{{MatchId: tr.lastMatch}}
	if err = db.AttachObservations(ctx, tr.playerID, ms); err != nil || ms[0].Observation == nil {
		t.Fatal("missing observation", err)
	}
	if err = tr.check(ctx); err != nil || tr.lastMatch != ms[0].MatchId {
		t.Fatal("history changed or check failed", err)
	}
	t.Log("Profile Elo", ms[0].Observation.Elo)
}
