package faceit

import (
	"fmt"
	"math"
	"sort"
	"strconv"
)

func countField(s string) (int, bool) {
	n, err := strconv.Atoi(s)
	return n, err == nil && n >= 0
}

func (u *UtilityTotals) add(m PlayerMatchStats) bool {
	damage, a := countField(m.DamageUtility)
	throws, b := countField(m.UtilityThrows)
	hits, c := countField(m.UtilityHits)
	flashes, d := countField(m.FlashHits)
	if !a || !b || !c || !d || hits > throws {
		return false
	}
	u.Players++
	u.Damage += damage
	u.Throws += throws
	u.Hits += hits
	u.Flashes += flashes
	return true
}

type styleSample struct {
	games, rounds, sniper, entries, wins, one, oneWins, two, twoWins int
	self, others                                                     UtilityTotals
	peerRounds                                                       int
}

func (s *styleSample) include(m PlayerMatchStats) {
	if m.Peers == nil || m.Peers.Players < 1 {
		return
	}
	var v [8]int
	for i, raw := range []string{m.Rounds, m.SniperKills, m.Entries, m.EntryWins, m.OneCount, m.OneWins, m.TwoCount, m.TwoWins} {
		n, ok := countField(raw)
		if !ok {
			return
		}
		v[i] = n
	}
	if v[0] == 0 || v[2] > v[0] || v[3] > v[2] || v[5] > v[4] || v[7] > v[6] || !s.self.add(m) {
		return
	}
	s.games++
	s.rounds += v[0]
	s.sniper += v[1]
	s.entries += v[2]
	s.wins += v[3]
	s.one += v[4]
	s.oneWins += v[5]
	s.two += v[6]
	s.twoWins += v[7]
	s.peerRounds += m.Peers.Players * v[0]
	s.others.Damage += m.Peers.Damage
	s.others.Hits += m.Peers.Hits
	s.others.Throws += m.Peers.Throws
	s.others.Flashes += m.Peers.Flashes
}

func clampScore(v float64) float64 { return max(0, min(100, v)) }

// Fifty is the peer average. A relative change of one percent adds one point.
func relativeScore(ratio float64) float64 { return clampScore(100*ratio - 50) }

func clutchScore(wins, attempts int, prior float64) float64 {
	const pseudoAttempts = 20
	rate := (float64(wins) + pseudoAttempts*prior) / float64(attempts+pseudoAttempts)
	return relativeScore(rate / prior)
}

func enrichStyle(p *PlaystyleReport, matches []PlayerMatchStats) {
	var s styleSample
	for _, m := range matches {
		s.include(m)
	}
	p.StyleMatches = s.games
	if len(matches) < 20 {
		p.Role = "Недостатньо даних"
		return
	}
	if s.games < 20 || s.games*2 < len(matches) || s.others.Damage == 0 || s.others.Hits == 0 || s.others.Flashes == 0 {
		p.Legacy = true
		return
	}
	r := float64(s.rounds)
	peerR := float64(s.peerRounds)
	freq := clampScore(100 * (float64(s.entries)/r - 0.15) / 0.11)
	// Shrink sparse opening results towards an even duel.
	success := 100 * (float64(s.wins) + 10) / float64(s.entries+20)
	entry := 0.60*freq + 0.40*success
	anchor := 0.50*(100-freq) + 0.50*success
	sniper := clampScore(80 * float64(s.sniper) / r / 0.15)
	damage := float64(s.self.Damage) / r / (float64(s.others.Damage) / peerR)
	accuracy := float64(s.self.Hits) / float64(max(1, s.self.Throws)) / (float64(s.others.Hits) / float64(s.others.Throws))
	flashes := float64(s.self.Flashes) / r / (float64(s.others.Flashes) / peerR)
	support := 0.60*relativeScore(damage*accuracy) + 0.40*relativeScore(flashes)
	clutch := 0.45*clutchScore(s.oneWins, s.one, 0.379) + 0.55*clutchScore(s.twoWins, s.two, 0.218)
	scores := []StyleScore{{"Sniper", sniper}, {"Entry", entry}, {"Anchor", anchor}, {"Support", support}, {"Clutcher", clutch}}
	sort.SliceStable(scores, func(i, j int) bool { return scores[i].Score > scores[j].Score })
	p.Role = "Rifler"
	switch {
	case sniper >= 80:
		p.Role = "Sniper"
	case entry >= 80 && clutch >= 80:
		p.Role = "Carry"
	default:
		for _, score := range scores {
			if score.Name != "Sniper" && score.Score > 60 {
				p.Role = score.Name
				break
			}
		}
	}
	for i := range scores {
		if p.Secondary == "" && scores[i].Name != p.Role && p.Role != "Rifler" {
			p.Secondary = scores[i].Name
		}
		scores[i].Score = math.Round(scores[i].Score*10) / 10
	}
	p.Scores = scores
	p.Rounds = s.rounds
	p.Description = fmt.Sprintf("%d раундів · перші дуелі %d/%d · шкода гранатами %.2f за раунд · успішні флешки %.2f за раунд · 1v1 %d/%d · 1v2 %d/%d", s.rounds, s.wins, s.entries, float64(s.self.Damage)/r, float64(s.self.Flashes)/r, s.oneWins, s.one, s.twoWins, s.two)
}
