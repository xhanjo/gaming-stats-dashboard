package faceit

import "math"

func calculateClusters(matches []PlayerMatchStats) ClusterReport {
	n := len(matches)
	if n == 0 {
		return ClusterReport{}
	}

	var starPts, midPts, lowPts []ClusterPoint

	for i, m := range matches {
		kd, valid := matchKD(m)
		if !valid {
			continue
		}
		adr, ok := number(m.ADR)
		if !ok {
			continue
		}

		pt := ClusterPoint{
			KD:         math.Round(kd*100) / 100,
			ADR:        math.Round(adr*10) / 10,
			MatchIndex: i,
		}

		if (kd >= 1.15 && adr >= 90) || kd >= 1.3 {
			pt.Cluster = 0
			starPts = append(starPts, pt)
		} else if (kd < 0.95 && adr < 65) || adr < 55 {
			pt.Cluster = 2
			lowPts = append(lowPts, pt)
		} else {
			pt.Cluster = 1
			midPts = append(midPts, pt)
		}
	}

	n = len(starPts) + len(midPts) + len(lowPts)
	if n == 0 {
		return ClusterReport{}
	}
	starPct := math.Round(float64(len(starPts))*1000/float64(n)) / 10
	midPct := math.Round(float64(len(midPts))*1000/float64(n)) / 10
	lowPct := math.Round(float64(len(lowPts))*1000/float64(n)) / 10

	return ClusterReport{
		StarPoints:  starPts,
		MidPoints:   midPts,
		LowPoints:   lowPts,
		StarPercent: starPct,
		MidPercent:  midPct,
		LowPercent:  lowPct,
	}
}
