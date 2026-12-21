package faceit

import "math"

func matchKD(m PlayerMatchStats) (float64, bool) {
	k, a := countField(m.Kills)
	d, b := countField(m.Deaths)
	if !a || !b || d == 0 {
		return 0, false
	}
	return float64(k) / float64(d), true
}

func calculateStability(matches []PlayerMatchStats) StabilityReport {
	var kdArray []float64
	var sumKD float64
	for _, m := range matches {
		if kd, ok := matchKD(m); ok {
			kdArray = append(kdArray, kd)
			sumKD += kd
		}
	}
	n := len(kdArray)
	if n < 2 {
		return StabilityReport{SampleSize: n, StatusText: "Недостатньо даних", ColorHex: "#9ca3af"}
	}
	meanKD := sumKD / float64(n)

	var sumSquaredDiffs float64
	for _, kd := range kdArray {
		diff := kd - meanKD
		sumSquaredDiffs += diff * diff
	}
	kdStdDev := math.Sqrt(sumSquaredDiffs / float64(n))

	rawScore := math.Max(0, 100.0-(kdStdDev*75.0))
	score := int(math.Round(rawScore))

	statusText := "Максимальна"
	colorHex := "#10b981"
	if score < 85 {
		statusText = "Висока"
		colorHex = "#3b82f6"
	}
	if score < 70 {
		statusText = "Середня"
		colorHex = "#f59e0b"
	}
	if score < 30 {
		statusText = "Низька"
		colorHex = "#ef4444"
	}

	return StabilityReport{
		SampleSize: n, Score: score,
		StatusText: statusText,
		ColorHex:   colorHex,
		KDStdDev:   kdStdDev,
		MeanKD:     meanKD,
	}
}
