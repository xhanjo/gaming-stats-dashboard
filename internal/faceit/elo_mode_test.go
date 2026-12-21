package faceit

import (
	"slices"
	"testing"
)

func TestModeEvidence(t *testing.T) {
	for raw, want := range map[string]string{"": "unknown", "5v5": "unknown", "Europe 5v5 Queue": "unknown", "premium_super_match": "premium", "STANDARD": "standard", "super match": "super", "not premium": "unknown"} {
		item := MatchHistoryItem{CompetitionType: "matchmaking", MatchType: raw}
		if got := item.mode(); got != want {
			t.Fatal(raw, got, want)
		}
		item.CompetitionType = "hub"
		if item.mode() != "unknown" {
			t.Fatal("hub misclassified")
		}
	}
}
func TestMixedHistory(t *testing.T) {
	ms := []PlayerMatchStats{{Result: "1", Mode: "premium"}, {Result: "0", Mode: "super"}, {Result: "1", Mode: "unknown"}}
	a := CalculateStatsFromHistory(ms, 3003).Analytics
	if !slices.Equal(a.HistoryElo, []int{2998, 2973, 3003}) || a.AutoElo != nil {
		t.Fatal(a.HistoryElo, a.AutoElo)
	}
	for premium := 0; premium <= 10; premium++ {
		for wins := 0; wins <= 10; wins++ {
			games := make([]PlayerMatchStats, 10)
			for i := range games {
				games[i].Mode = "standard"
				games[i].Result = "0"
				if i < premium {
					games[i].Mode = "premium"
				}
				if i < wins {
					games[i].Result = "1"
				}
			}
			s := automaticScenario(simulateEloScenarios(3003, games, 10), games)
			if s == nil || s.PremiumGames != premium {
				t.Fatal(s)
			}
			for _, scenario := range []struct {
				path   []int
				w, end int
			}{{s.ExpectedPath, s.ExpWins, s.FinalExpected}, {s.PessimisticPath, s.PesWins, s.FinalPessimistic}, {s.OptimisticPath, s.OptWins, s.FinalOptimistic}} {
				prev, p, w := 3003, 0, 0
				for _, rating := range scenario.path {
					d := rating - prev
					if d > 0 {
						w++
					}
					if d == 30 || d == -30 {
						p++
					} else if d != 25 && d != -25 {
						t.Fatal(d)
					}
					prev = rating
				}
				if p != premium || w != scenario.w || prev != scenario.end {
					t.Fatal(s)
				}
			}
		}
	}
}
