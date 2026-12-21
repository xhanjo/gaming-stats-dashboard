package storage

import (
	"testing"

	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
)

func TestFillStyleDetails(t *testing.T) {
	ctx := t.Context()
	db, err := New(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err = db.InitTable(ctx); err != nil {
		t.Fatal(err)
	}
	old := faceit.PlayerMatchStats{MatchId: "old", Mode: "premium", CreatedAt1: 1700000000, Result: "1", ADR: "83", SniperKills: "2"}
	p := &faceit.PlayerProfile{PlayerID: "p", Nickname: "legacy", Window: []string{"old"}, Games: map[string]faceit.GameInfo{"cs2": {FaceitElo: 1500}}, Recent: faceit.CalculateStatsFromHistory([]faceit.PlayerMatchStats{old}, 1500)}
	if err = db.SavePlayer(ctx, p); err != nil {
		t.Fatal(err)
	}
	before, err := db.GetPlayer(ctx, "legacy")
	if err != nil {
		t.Fatal(err)
	}
	details := []faceit.PlayerMatchStats{{MatchId: "old", Rounds: "24", EntryWins: "2", SniperKills: "9", Peers: &faceit.UtilityTotals{Players: 9}}}
	for _, want := range []int{1, 0} {
		if n, err := db.FillStyleDetails(ctx, "p", details); err != nil || n != want {
			t.Fatal(n, err)
		}
	}
	after, err := db.GetPlayer(ctx, "legacy")
	if err != nil {
		t.Fatal(err)
	}
	m := after.Recent.MatchHistory[0]
	if m.ADR != "83" || m.Mode != "premium" || m.SniperKills != "2" || m.EntryWins != "2" || m.Peers.Players != 9 || m.Rounds != "24" || !before.LastUpdated.Equal(after.LastUpdated) || after.Window[0] != "old" {
		t.Fatal("unexpected migration", m)
	}
}
