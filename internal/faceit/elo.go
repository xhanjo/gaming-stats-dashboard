package faceit

import (
	"strings"
	"time"
)

type EloObservation struct {
	MatchID    string `json:"match_id"`
	FinishedAt int64  `json:"finished_at"`
	ObservedAt int64  `json:"observed_at"`
	Elo        int    `json:"elo"`
	Source     string `json:"source"`
}

// Only associate a profile read with the latest game if it had already
// finished before the request. Allow time for asynchronous rating updates.
func (item MatchHistoryItem) ReadyForObservation(requested time.Time) bool {
	return item.MatchID != "" && strings.EqualFold(item.Status, "finished") && item.FinishedAt > 0 &&
		requested.Unix()-item.FinishedAt >= 180
}

func (item MatchHistoryItem) Observation(elo int, requested, received time.Time) *EloObservation {
	if !item.ReadyForObservation(requested) || elo <= 0 || received.Before(requested) {
		return nil
	}
	return &EloObservation{item.MatchID, item.FinishedAt, received.Unix(), elo, "faceit_profile"}
}

// The shared queue name and player subscription do not identify match type.
func (item MatchHistoryItem) mode() string {
	if !strings.EqualFold(item.CompetitionType, "matchmaking") {
		return "unknown"
	}
	label := strings.NewReplacer("_", " ", "-", " ").Replace(strings.ToLower(strings.TrimSpace(item.MatchType)))
	switch label {
	case "premium", "premium match", "premium super match":
		return "premium"
	case "standard", "standard match":
		return "standard"
	case "super", "super match":
		return "super"
	default:
		return "unknown"
	}
}

func estimatedHistory(currentElo int, matches []PlayerMatchStats) []int {
	history := make([]int, len(matches))
	for i, m := range matches {
		if m.Observation != nil {
			currentElo = m.Observation.Elo
		}
		history[len(matches)-1-i] = currentElo
		step := eloChangePerMatch
		if m.Mode == "premium" {
			step = premiumStep
		}
		if isMatchWin(m) {
			currentElo -= step
		} else {
			currentElo += step
		}
	}
	return history
}

func CalculateEloRegression(currentElo int, matches []PlayerMatchStats) float64 {
	matches = knownResults(matches)
	if len(matches) <= 1 {
		return 0
	}

	n := len(matches)
	eloHistory := estimatedHistory(currentElo, matches)
	// The historical slope is a trend, not a possible single-game Elo change.
	centre := float64(n-1) / 2
	var xy, xx float64
	for i, y := range eloHistory {
		x := float64(i) - centre
		xy += x * float64(y)
		xx += x * x
	}
	return xy / xx
}
