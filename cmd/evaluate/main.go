package main

import (
	"encoding/csv"
	"fmt"
	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
	"io"
	"log"
	"math"
	"os"
	"strconv"
	"strings"
)

func evaluate(input io.Reader) (int, float64, float64, error) {
	r := csv.NewReader(input)
	head, err := r.Read()
	if err != nil || len(head) != 3 || strings.Join(head, ",") != "elo_before,prior_results,elo_after_10" {
		return 0, 0, 0, fmt.Errorf("expected elo_before,prior_results,elo_after_10")
	}
	var model, baseline float64
	n := 0
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return 0, 0, 0, err
		}
		start, a := strconv.Atoi(row[0])
		actual, b := strconv.Atoi(row[2])
		if a != nil || b != nil || start <= 0 || actual <= 0 || len(row[1]) < 1 || len(row[1]) > 200 || strings.Trim(row[1], "01") != "" {
			return 0, 0, 0, fmt.Errorf("invalid sample %d", n+1)
		}
		var matches []faceit.PlayerMatchStats
		for _, result := range row[1] {
			matches = append(matches, faceit.PlayerMatchStats{Result: string(result)})
		}
		expected := faceit.CalculateStatsFromHistory(matches, start).Analytics.EloScenarios.FinalExpected
		model += math.Abs(float64(expected - actual))
		baseline += math.Abs(float64(start - actual))
		n++
	}
	if n == 0 {
		return 0, 0, 0, fmt.Errorf("no samples")
	}
	return n, model / float64(n), baseline / float64(n), nil
}
func main() {
	if len(os.Args) != 2 {
		log.Fatal("usage: go run ./cmd/evaluate snapshots.csv")
	}
	f, err := os.Open(os.Args[1])
	if err != nil {
		log.Fatal(err)
	}
	defer f.Close()
	n, model, baseline, err := evaluate(f)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("n=%d, MAE standard scenario=%.2f Elo, MAE unchanged=%.2f Elo\n", n, model, baseline)
}
