package faceit

import (
	"fmt"
	"math"
	"strconv"
)

func calculateWinConditions(matches []PlayerMatchStats, avgADR float64) WinConditionsReport {
	matches = knownResults(matches)
	n := len(matches)
	if n == 0 {
		return WinConditionsReport{}
	}

	totalWins := 0
	var highAdrMatches, highAdrWins int
	var highKdMatches, highKdWins int
	var highKillsMatches, highKillsWins int
	var highEntryMatches, highEntryWins int
	var highAssistMatches, highAssistWins int

	for _, m := range matches {
		isWin := isMatchWin(m)
		if isWin {
			totalWins++
		}

		if adr, ok := number(m.ADR); ok && adr+1e-9 >= avgADR {
			highAdrMatches++
			if isWin {
				highAdrWins++
			}
		}

		if kd, ok := matchKD(m); ok && kd >= 1.15 {
			highKdMatches++
			if isWin {
				highKdWins++
			}
		}

		killsInt := parseIntSafe(m.Kills)
		if killsInt >= 18 {
			highKillsMatches++
			if isWin {
				highKillsWins++
			}
		}

		entryInt := parseIntSafe(m.FirstKills)
		if entryInt >= 2 {
			highEntryMatches++
			if isWin {
				highEntryWins++
			}
		}

		ast := parseIntSafe(m.Assists)
		if ast >= 5 {
			highAssistMatches++
			if isWin {
				highAssistWins++
			}
		}
	}

	calcWR := func(wins, total int) float64 {
		if total == 0 {
			return 0
		}
		return 100 * float64(wins) / float64(total)
	}
	baseline := calcWR(totalWins, n)
	highAdrWR := calcWR(highAdrWins, highAdrMatches)
	highKdWR := calcWR(highKdWins, highKdMatches)
	highKillsWR := calcWR(highKillsWins, highKillsMatches)
	highEntryWR := calcWR(highEntryWins, highEntryMatches)
	highAssistWR := calcWR(highAssistWins, highAssistMatches)

	getColor := func(wr, base float64) string {
		if wr >= base+5 {
			return "text-green-400"
		}
		if wr <= base-5 {
			return "text-red-400"
		}
		return "text-yellow-400"
	}

	optional := func(v float64, n int) *float64 {
		if n == 0 {
			return nil
		}
		v = math.Round(v*10) / 10
		return &v
	}
	threshold := strconv.FormatFloat(math.Ceil(avgADR*10-1e-8)/10, 'f', 1, 64)

	return WinConditionsReport{
		SampleSize:      n,
		BaselineWinRate: math.Round(baseline*10) / 10,
		HighADR: WinConditionMetric{
			Label:            fmt.Sprintf("ADR ≥ %s", threshold),
			Description:      "Шкода за раунд не нижча за середню у вибірці",
			ThresholdVal:     threshold,
			WinRate:          optional(highAdrWR, highAdrMatches),
			DiffFromBaseline: optional(highAdrWR-baseline, highAdrMatches),
			TotalMatches:     highAdrMatches,
			ColorClass:       getColor(highAdrWR, baseline),
		},
		HighKD: WinConditionMetric{
			Label:            "K/D ≥ 1.15",
			Description:      "Упевнений позитивний баланс кілів до смертей",
			ThresholdVal:     "1.15",
			WinRate:          optional(highKdWR, highKdMatches),
			DiffFromBaseline: optional(highKdWR-baseline, highKdMatches),
			TotalMatches:     highKdMatches,
			ColorClass:       getColor(highKdWR, baseline),
		},
		HighKills: WinConditionMetric{
			Label:            "18+ Кілів за гру",
			Description:      "Високий індивідуальний імпакт та фрагінг (MR12)",
			ThresholdVal:     "18",
			WinRate:          optional(highKillsWR, highKillsMatches),
			DiffFromBaseline: optional(highKillsWR-baseline, highKillsMatches),
			TotalMatches:     highKillsMatches,
			ColorClass:       getColor(highKillsWR, baseline),
		},
		HighEntry: WinConditionMetric{
			Label:            "2+ First Kills (Ентрі)",
			Description:      "Відкриття раундів першим фрагом у раунді",
			ThresholdVal:     "2",
			WinRate:          optional(highEntryWR, highEntryMatches),
			DiffFromBaseline: optional(highEntryWR-baseline, highEntryMatches),
			TotalMatches:     highEntryMatches,
			ColorClass:       getColor(highEntryWR, baseline),
		},
		HighAssists: WinConditionMetric{
			Label:            "5+ Асистів за гру",
			Description:      "Командна підтримка, асисти та спільні розміни",
			ThresholdVal:     "5",
			WinRate:          optional(highAssistWR, highAssistMatches),
			DiffFromBaseline: optional(highAssistWR-baseline, highAssistMatches),
			TotalMatches:     highAssistMatches,
			ColorClass:       getColor(highAssistWR, baseline),
		},
	}
}
