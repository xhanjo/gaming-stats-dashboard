package storage

import (
	"path/filepath"
	"testing"
	"time"

	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
)

func TestObservedHistory(t *testing.T) {
	ctx := t.Context()
	path := filepath.Join(t.TempDir(), "test.db")
	open := func() *Storage {
		db, err := New(path)
		if err != nil {
			t.Fatal(err)
		}
		if err = db.InitTable(ctx); err != nil {
			t.Fatal(err)
		}
		return db
	}
	db := open()
	item := faceit.MatchHistoryItem{Status: "finished", FinishedAt: 100, MatchID: "a"}
	at := time.Unix(300, 0)
	if item.Observation(1500, time.Unix(279, 0), at) != nil {
		t.Fatal("premature sample")
	}
	save := func(id string, elo int, offset int) {
		item.MatchID = id
		o := item.Observation(elo, at, at.Add(time.Duration(offset)*time.Second))
		if err := db.SaveObservation(ctx, "p", *o); err != nil {
			t.Fatal(err)
		}
	}
	save("a", 1500, 0)
	save("b", 1522, 10)
	save("c", 1495, 20)
	save("b", 1600, 30)
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	db = open()
	defer db.Close()
	p := &faceit.PlayerProfile{PlayerID: "p", Nickname: "renamed", Window: []string{"a"}, Games: map[string]faceit.GameInfo{"cs2": {FaceitElo: 1500}}}
	if err := db.SavePlayer(ctx, p); err != nil {
		t.Fatal(err)
	}
	for i, id := range []string{"a", "c"} {
		if err := db.ExpireStaleWindow(ctx, "p", faceit.EloObservation{MatchID: id, Elo: 1500}); err != nil {
			t.Fatal(err)
		}
		got, err := db.GetPlayer(ctx, "renamed")
		if err != nil || len(got.Window) != 1-i {
			t.Fatal("unexpected cache window", err)
		}
	}
	ms := []faceit.PlayerMatchStats{{MatchId: "c", Result: "0"}, {MatchId: "b", Result: "1"}, {MatchId: "a", Result: "1"}, {MatchId: "gap", Result: "0"}}
	if err := db.AttachObservations(ctx, "other", ms); err != nil || ms[0].Observation != nil {
		t.Fatal("player isolation", err)
	}
	if err := db.AttachObservations(ctx, "p", ms); err != nil || ms[3].Observation != nil {
		t.Fatal("gap", err)
	}
	if slope := faceit.CalculateEloRegression(1600, ms[:3]); slope != -2.5 || ms[1].Observation.Elo != 1522 {
		t.Fatal(slope)
	}
}
