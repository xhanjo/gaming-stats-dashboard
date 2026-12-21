package faceit

import "math"

const premiumStep = 30

func simulateEloScenarios(currentElo int, matches []PlayerMatchStats, futureSteps int) EloScenariosReport {
	return simulateWithStep(currentElo, matches, futureSteps, eloChangePerMatch)
}

func simulateWithStep(currentElo int, matches []PlayerMatchStats, futureSteps, step int) EloScenariosReport {
	matches = knownResults(matches)
	n := len(matches)
	if n == 0 || futureSteps <= 0 {
		return EloScenariosReport{CurrentElo: currentElo, PredictedElo: currentElo}
	}

	wins := 0
	for _, m := range matches {
		if isMatchWin(m) {
			wins++
		}
	}

	wr := float64(wins) / float64(n)
	if wr < 0.2 {
		wr = 0.2
	} else if wr > 0.8 {
		wr = 0.8
	}

	expWins := int(math.Round(float64(futureSteps) * wr))
	optWins := winQuantile(futureSteps, wr, 0.9)
	pesWins := winQuantile(futureSteps, wr, 0.1)
	expectedPath := generateDeterministicPath(currentElo, futureSteps, expWins, step)
	optimisticPath := generateDeterministicPath(currentElo, futureSteps, optWins, step)
	pessimisticPath := generateDeterministicPath(currentElo, futureSteps, pesWins, step)

	premium := 0
	if step == premiumStep {
		premium = futureSteps
	}
	last := futureSteps - 1
	return EloScenariosReport{
		CurrentElo:       currentElo,
		Probability:      wr,
		PremiumGames:     premium,
		Step:             step,
		PredictedElo:     expectedPath[last],
		ExpectedPath:     expectedPath,
		OptimisticPath:   optimisticPath,
		PessimisticPath:  pessimisticPath,
		FinalExpected:    expectedPath[last],
		FinalOptimistic:  optimisticPath[last],
		FinalPessimistic: pessimisticPath[last],
		OptWins:          optWins,
		PesWins:          pesWins,
		ExpWins:          expWins,
		FutureSteps:      futureSteps,
	}
}

// generateDeterministicPath створює реалістичну траєкторію Elo без випадковості, щоб відповідь API була ідемпотентною
func generateDeterministicPath(startElo, totalSteps, winsCount, step int) []int {
	path := make([]int, totalSteps)
	current := startElo

	// Рівномірний розподіл перемог і поразок за алгоритмом Брезенхема
	accum := 0
	for i := 0; i < totalSteps; i++ {
		accum += winsCount
		if accum >= totalSteps {
			current += step
			accum -= totalSteps
		} else {
			current -= step
		}
		path[i] = current
	}

	return path
}

// Quantiles for independent games at a fixed probability of winning.
func winQuantile(n int, p, q float64) int {
	mass := math.Pow(1-p, float64(n))
	cumulative := mass
	for k := 0; k < n; k++ {
		if cumulative >= q {
			return k
		}
		mass *= float64(n-k) / float64(k+1) * p / (1 - p)
		cumulative += mass
	}
	return n
}

// Avoid extrapolating a mode distribution from a partially labelled queue.
func automaticScenario(base EloScenariosReport, matches []PlayerMatchStats) *EloScenariosReport {
	if base.FutureSteps == 0 || len(matches) == 0 {
		return nil
	}
	premium := 0
	for _, m := range matches {
		switch m.Mode {
		case "premium":
			premium++
		case "standard", "super":
		default:
			return nil
		}
	}
	n := base.FutureSteps
	count := int(math.Round(float64(premium*n) / float64(len(matches))))
	base.PremiumGames = count
	if count == 0 {
		return &base
	}
	if count == n {
		full := simulateWithStep(base.CurrentElo, matches, n, premiumStep)
		return &full
	}
	base.Step = 0 // mixed path, no single step size
	// Allocate Premium games proportionally across wins and losses.
	mixed := func(wins int) []int {
		premiumWins := int(math.Round(float64(wins*count) / float64(n)))
		normalWins := wins - premiumWins
		current := base.CurrentElo
		path := make([]int, n)
		for i := range n {
			before := i * count / n
			after := (i + 1) * count / n
			step := eloChangePerMatch
			won := (i-before+1)*normalWins/(n-count) > (i-before)*normalWins/(n-count)
			if after > before {
				step = premiumStep
				won = after*premiumWins/count > before*premiumWins/count
			}
			if won {
				current += step
			} else {
				current -= step
			}
			path[i] = current
		}
		return path
	}
	base.ExpectedPath = mixed(base.ExpWins)
	base.OptimisticPath = mixed(base.OptWins)
	base.PessimisticPath = mixed(base.PesWins)
	base.FinalExpected = base.ExpectedPath[n-1]
	base.PredictedElo = base.FinalExpected
	base.FinalOptimistic = base.OptimisticPath[n-1]
	base.FinalPessimistic = base.PessimisticPath[n-1]
	return &base
}
