package faceit

import (
	"testing"
	"time"
)

func TestCalculateStability(t *testing.T) {
	t.Parallel()
	// 1. Порожній список
	rep := calculateStability(nil)
	if rep.Score != 0 {
		t.Errorf("Expected 0 for empty list, got %d", rep.Score)
	}

	// 2. Ідеально стабільний гравець (усі матчі однаковий K/D = 1.5)
	stableMatches := []PlayerMatchStats{
		{Kills: "15", Deaths: "10"},
		{Kills: "15", Deaths: "10"},
		{Kills: "15", Deaths: "10"},
	}
	stableRep := calculateStability(stableMatches)
	if stableRep.Score != 100 {
		t.Errorf("Expected score 100 for identical KD, got %d", stableRep.Score)
	}
	if stableRep.StatusText != "Максимальна" {
		t.Errorf("Expected 'Максимальна', got %s", stableRep.StatusText)
	}

	// 3. Нестабільний гравець (то 3.0, то 0.1)
	unstableMatches := []PlayerMatchStats{
		{Kills: "30", Deaths: "10"}, // 3.0
		{Kills: "1", Deaths: "10"},  // 0.1
		{Kills: "35", Deaths: "10"}, // 3.5
		{Kills: "2", Deaths: "10"},  // 0.2
	}
	unstableRep := calculateStability(unstableMatches)
	if unstableRep.Score >= 50 {
		t.Errorf("Expected low stability score, got %d", unstableRep.Score)
	}
}

func TestCalculateClusters(t *testing.T) {
	t.Parallel()
	matches := []PlayerMatchStats{
		{Kills: "25", Deaths: "10", ADR: "95"}, // Carry (KD=2.5, ADR=95)
		{Kills: "15", Deaths: "15", ADR: "75"}, // Average (KD=1.0, ADR=75)
		{Kills: "5", Deaths: "15", ADR: "50"},  // Low Impact (KD=0.33, ADR=50)
	}

	res := calculateClusters(matches)
	if len(res.StarPoints) != 1 {
		t.Errorf("Expected 1 star point, got %d", len(res.StarPoints))
	}
	if len(res.MidPoints) != 1 {
		t.Errorf("Expected 1 mid point, got %d", len(res.MidPoints))
	}
	if len(res.LowPoints) != 1 {
		t.Errorf("Expected 1 low point, got %d", len(res.LowPoints))
	}
	if res.StarPercent != 33.3 {
		t.Errorf("Expected 33.3%% star, got %v%%", res.StarPercent)
	}
}

func TestSimulateEloScenarios(t *testing.T) {
	t.Parallel()
	matches := []PlayerMatchStats{
		{Result: "1"}, {Result: "1"}, {Result: "1"},
		{Result: "0"}, {Result: "0"},
	}

	currentElo := 2000
	scenarios := simulateEloScenarios(currentElo, matches, 10)

	if len(scenarios.ExpectedPath) != 10 {
		t.Fatalf("Expected 10 steps in path, got %d", len(scenarios.ExpectedPath))
	}
	if scenarios.FinalOptimistic < scenarios.FinalExpected {
		t.Errorf("Optimistic (%d) should be >= Expected (%d)", scenarios.FinalOptimistic, scenarios.FinalExpected)
	}
	if scenarios.FinalPessimistic > scenarios.FinalExpected {
		t.Errorf("Pessimistic (%d) should be <= Expected (%d)", scenarios.FinalPessimistic, scenarios.FinalExpected)
	}
}

func TestCalculateWinConditions(t *testing.T) {
	t.Parallel()
	matches := []PlayerMatchStats{
		{Result: "1", ADR: "100", Kills: "20", Deaths: "10", Assists: "6", FirstKills: "3"},
		{Result: "1", ADR: "90", Kills: "18", Deaths: "10", Assists: "5", FirstKills: "2"},
		{Result: "0", ADR: "60", Kills: "10", Deaths: "15", Assists: "2", FirstKills: "0"},
		{Result: "0", ADR: "50", Kills: "8", Deaths: "16", Assists: "1", FirstKills: "1"},
	}

	wc := calculateWinConditions(matches, 75.0)
	if wc.BaselineWinRate != 50 {
		t.Errorf("Expected 50%% baseline winrate, got %v%%", wc.BaselineWinRate)
	}
	if *wc.HighADR.WinRate != 100 {
		t.Errorf("Expected 100%% high ADR winrate, got %v%%", *wc.HighADR.WinRate)
	}
	if *wc.HighKD.WinRate != 100 {
		t.Errorf("Expected 100%% high KD winrate, got %v%%", *wc.HighKD.WinRate)
	}
	if *wc.HighKills.WinRate != 100 {
		t.Errorf("Expected 100%% high kills winrate, got %v%%", *wc.HighKills.WinRate)
	}
	if *wc.HighEntry.WinRate != 100 {
		t.Errorf("Expected 100%% high entry winrate, got %v%%", *wc.HighEntry.WinRate)
	}
	if *wc.HighAssists.WinRate != 100 {
		t.Errorf("Expected 100%% high assists winrate, got %v%%", *wc.HighAssists.WinRate)
	}
}

func TestCalculatePlayActivity(t *testing.T) {
	t.Parallel()
	fixedTime := time.Date(2026, time.October, 5, 14, 0, 0, 0, time.UTC)
	refUnix := fixedTime.Unix()
	matches := []PlayerMatchStats{
		{Result: "1", CreatedAt1: refUnix},
		{Result: "0", CreatedAt1: refUnix - 3600},
	}

	act := CalculatePlayActivityAt(matches, fixedTime)
	if act == nil {
		t.Fatal("Expected non-nil activity report")
	}
	if act.TotalMatches != 2 {
		t.Errorf("Expected 2 total matches, got %d", act.TotalMatches)
	}
	if act.TotalWins != 1 {
		t.Errorf("Expected 1 win, got %d", act.TotalWins)
	}
	if act.MostActiveMonthName != "жовтень" {
		t.Errorf("Expected most active month 'жовтень', got '%s'", act.MostActiveMonthName)
	}
	if act.MostActiveMonthMatches != 2 {
		t.Errorf("Expected 2 matches in most active month, got %d", act.MostActiveMonthMatches)
	}
	if len(act.HourlyDistribution) != 24 {
		t.Errorf("Expected 24 hours, got %d", len(act.HourlyDistribution))
	}
	if len(act.DailyDistribution) != 7 {
		t.Errorf("Expected 7 days, got %d", len(act.DailyDistribution))
	}
}

func TestReportNormalization(t *testing.T) {
	for _, tc := range []struct {
		raw  string
		want float64
		n    int
	}{{"", 80, 1}, {"NaN", 80, 1}, {"0", 40, 2}} {
		f := CalculateStatsFromHistory([]PlayerMatchStats{{ADR: "80", Result: "true"}, {ADR: tc.raw, I10: "0"}, {Result: "?"}}, 1500)
		if f.AvgADR != tc.want || f.ADRCount != tc.n || f.MatchHistory[0].Result != "1" || f.MatchHistory[1].Result != "0" || f.MatchHistory[2].Result != "" || f.Analytics.WinConditions.BaselineWinRate != 50 {
			t.Fatal(f)
		}
	}
	s := simulateEloScenarios(1500, []PlayerMatchStats{{Result: "1"}, {Result: "1"}, {I10: "1"}, {Result: "0"}, {Result: "0"}}, 10)
	if group := calculateWinConditions([]PlayerMatchStats{{Result: "0"}}, 0).HighKills; group.WinRate != nil || group.DiffFromBaseline != nil {
		t.Fatal(group)
	}
	if s.FinalExpected != 1550 {
		t.Fatal(s)
	}
}

func TestAnalyticsSampleEdges(t *testing.T) {
	bad := []PlayerMatchStats{{Kills: "30", Deaths: "0", ADR: "90"}, {Kills: "?", Deaths: "2", ADR: "75"}, {Kills: "5", Deaths: "4", ADR: "94"}}
	if s := calculateStability(bad); s.SampleSize != 1 || s.Score != 0 || s.StatusText != "Недостатньо даних" {
		t.Fatal(s)
	}
}
