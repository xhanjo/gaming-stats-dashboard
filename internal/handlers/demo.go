package handlers

import (
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
)

// WriteDemo uses synthetic matches only and never reads a player's stored data.
func WriteDemo(w http.ResponseWriter, n int) {
	now := time.Now().UTC().Truncate(time.Hour)
	maps := []string{"de_mirage", "de_nuke", "de_ancient"}
	var matches []faceit.PlayerMatchStats
	stats := &faceit.CS2Stats{Lifetime: faceit.LifetimeStats{Matches: "200", WinRate: "60%", AverageKD: "1.25"}}
	for i, name := range maps {
		stats.Segments = append(stats.Segments, faceit.Segment{Type: "Map", Mode: "5v5", Label: name, Stats: map[string]string{"Matches": strconv.Itoa([]int{67, 67, 66}[i]), "Win Rate %": strconv.Itoa(55 + 5*i), "Average K/D Ratio": "1.25"}})
	}
	for i := range n {
		result, score := "0", "9 / 13"
		if (i*7)%10 < 6 {
			result, score = "1", "13 / 9"
		}
		k := 9 + (i*7)%18
		matches = append(matches, faceit.PlayerMatchStats{
			MatchId: "demo-" + strconv.Itoa(i), Map: maps[i%3], Result: result, Score: score, CreatedAt1: now.Add(-time.Duration(i*13+i%4) * time.Hour).Unix(),
			Kills: strconv.Itoa(k), Deaths: strconv.Itoa(12 + i%5), Assists: strconv.Itoa(2 + i%7),
			ADR: strconv.Itoa(32 + k*3), HeadshotsPc: strconv.Itoa(32 + i%29), KRRatio: strconv.FormatFloat(float64(k)/22, 'f', 2, 64),
			FirstKills: strconv.Itoa(i % 5), SniperKills: strconv.Itoa(i % 4), TripleKills: strconv.Itoa(i % 2),
		})
	}
	p := faceit.PlayerProfile{Nickname: "Demo", Games: map[string]faceit.GameInfo{"cs2": {SkillLevel: 7, FaceitElo: 1500}}, Stats: stats, LastUpdated: now}
	if n == 0 {
		p.Nickname = "Empty"
		p.Stats = nil
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(report(p, matches, faceit.ReportStatus{Source: "demo", Requested: n, Found: n, HistoryUpdated: now}))
}
