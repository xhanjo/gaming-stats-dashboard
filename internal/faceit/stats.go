package faceit

type mean struct {
	sum float64
	n   int
}

func (a *mean) add(s string) {
	if v, ok := number(s); ok {
		a.sum += v
		a.n++
	}
}
func (a mean) value() float64 { return a.sum / float64(max(1, a.n)) }

func CalculateStatsFromHistory(formHistory []PlayerMatchStats, currentElo int) *RecentForm {
	if len(formHistory) == 0 {
		return nil
	}

	var totalKills, totalADR, totalHS, totalKR, totalAssists mean
	var totalEntry, totalSniper, totalMulti int
	successfulMatches := len(formHistory)

	formHistory = append([]PlayerMatchStats(nil), formHistory...)
	for i, stats := range formHistory {
		formHistory[i].Result = outcome(stats)
		if stats.Mode == "" {
			formHistory[i].Mode = "unknown"
		}
		totalKills.add(stats.Kills)
		totalADR.add(stats.ADR)
		totalHS.add(stats.HeadshotsPc)
		totalKR.add(stats.KRRatio)
		totalAssists.add(stats.Assists)
		totalEntry += parseIntSafe(stats.FirstKills)
		totalSniper += parseIntSafe(stats.SniperKills)

		// Рахуємо мультикіли (3k+)
		totalMulti += parseIntSafe(stats.TripleKills)
		totalMulti += parseIntSafe(stats.QuadroKills)
		totalMulti += parseIntSafe(stats.PentaKills)
	}

	avgKills := totalKills.value()
	avgSniper := float64(totalSniper) / float64(successfulMatches)
	avgEntry := float64(totalEntry) / float64(successfulMatches)
	avgAssists := totalAssists.value()
	avgADR := totalADR.value()
	avgHS := totalHS.value()
	avgMulti := float64(totalMulti) / float64(successfulMatches)

	role := DeterminePlaystyle(avgKills, avgSniper, avgEntry, avgAssists, avgADR, avgHS, avgMulti)

	trendM, _ := CalculateEloRegression(currentElo, formHistory)

	analytics := CalculateAnalytics(formHistory, currentElo, role, avgSniper, avgEntry, avgAssists, avgADR, avgHS, avgMulti)
	activity := CalculatePlayActivity(formHistory)

	return &RecentForm{
		ADRCount:         totalADR.n,
		MatchesAnalyzed:  successfulMatches,
		AvgKills:         avgKills,
		AvgADR:           avgADR,
		AvgHSPercentage:  avgHS,
		AvgKRRatio:       totalKR.value(),
		TotalEntryKills:  totalEntry,
		TotalSniperKills: totalSniper,
		PlaystyleRole:    analytics.Playstyle.Role,
		EloTrend:         trendM,
		Analytics:        analytics,
		Activity:         activity,
		MatchHistory:     formHistory,
	}
}
