package main

import (
	"strings"
	"testing"
)

func TestEvaluate(t *testing.T) {
	header := "elo_before,prior_results,elo_after_10\n"
	n, model, base, err := evaluate(strings.NewReader(header + "1500,11100,1540\n1500,10,1520\n"))
	if n != 2 || model != 15 || base != 30 || err != nil {
		t.Fatal(n, model, base, err)
	}
	_, model, _, err = evaluate(strings.NewReader(header + "1500,110,1583\n"))
	if err != nil || model != 17 {
		t.Fatal(model, err)
	}
	for _, sample := range []string{"", "1500,?,1500", "1500,10,"} {
		if _, _, _, err = evaluate(strings.NewReader(header + sample)); err == nil {
			t.Fatal(sample)
		}
	}
}
