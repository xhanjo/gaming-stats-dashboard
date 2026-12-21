package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/go-chi/chi/v5"
	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
	"github.com/xhanjo/gaming-stats-dashboard/internal/storage"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestRequestBudget(t *testing.T) {
	if testing.Short() {
		t.Skip("timed integration test")
	}
	var calls, active, peak atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		n := active.Add(1)
		defer active.Add(-1)
		for p := peak.Load(); n > p && !peak.CompareAndSwap(p, n); p = peak.Load() {
		}
		time.Sleep(5 * time.Millisecond)
		enc := json.NewEncoder(w)
		path := r.URL.Path
		switch {
		case path == "/players":
			id := r.URL.Query().Get("nickname")
			enc.Encode(faceit.PlayerProfile{Nickname: id, PlayerID: id, Games: map[string]faceit.GameInfo{"cs2": {FaceitElo: 1500}}})
		case strings.HasSuffix(path, "/history"):
			q := r.URL.Query()
			offset, _ := strconv.Atoi(q.Get("offset"))
			count, _ := strconv.Atoi(q.Get("limit"))
			var items []faceit.MatchHistoryItem
			for i := range count {
				items = append(items, faceit.MatchHistoryItem{MatchID: fmt.Sprint(offset + i), StartedAt: 1700000000 - int64(i+offset), Status: "finished", FinishedAt: 1700001000 - int64(i+offset)})
			}
			enc.Encode(faceit.MatchHistoryResponse{Items: items})
		case strings.HasPrefix(path, "/matches/"):
			var players []faceit.MatchPlayer
			for _, id := range []string{"a", "b", "c", "d"} {
				players = append(players, faceit.MatchPlayer{PlayerID: id, PlayerStats: faceit.PlayerMatchStats{Kills: "16", Deaths: "12", Assists: "3", Result: "1", ADR: "79", KRRatio: "0.8", HeadshotsPc: "40"}})
			}
			enc.Encode(faceit.MatchStatsResponse{Rounds: []faceit.MatchRound{{RoundStats: map[string]string{"Map": "de_nuke", "Score": "13 / 7"}, Teams: []faceit.MatchTeam{{Players: players}}}}})
		default:
			enc.Encode(faceit.CS2Stats{})
		}
	}))
	defer srv.Close()
	db, err := storage.New(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err = db.InitTable(context.Background()); err != nil {
		t.Fatal(err)
	}
	r := chi.NewRouter()
	r.Get("/api/player/{nickname}", GetPlayerStats(db, faceit.NewClient("test", faceit.WithBaseURL(srv.URL))))
	run := func(ids string, limit, want int) {
		t.Helper()
		calls.Store(0)
		start := time.Now()
		var wg sync.WaitGroup
		for _, id := range ids {
			wg.Go(func() {
				rr := httptest.NewRecorder()
				r.ServeHTTP(rr, httptest.NewRequest("GET", fmt.Sprintf("/api/player/%c?limit=%d", id, limit), nil))
				var p faceit.PlayerProfile
				if rr.Code != 200 || json.Unmarshal(rr.Body.Bytes(), &p) != nil || p.Status.Processed != limit {
					t.Errorf("unexpected response %d %+v", rr.Code, p.Status)
				} else if ms := p.Recent.MatchHistory; ms[0].Observation == nil || ms[0].Observation.Elo != 1500 || ms[1].Observation != nil {
					t.Error("expected only the latest match to have an observation")
				}
			})
		}
		wg.Wait()
		t.Log(ids, limit, calls.Load(), time.Since(start))
		if calls.Load() != int32(want) || peak.Load() > 5 {
			t.Fatalf("calls %d expected %d peak %d", calls.Load(), want, peak.Load())
		}
	}
	run("aa", 30, 33)
	run("a", 30, 0)
	run("a", 200, 174)
	run("a", 200, 0)
	run("b", 200, 204)
	run("cd", 30, 66)
}
