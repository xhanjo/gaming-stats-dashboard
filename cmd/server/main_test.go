package main

import (
	"encoding/json"
	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
	"net/http/httptest"
	"testing"
)

func TestDemoRouter(t *testing.T) {
	r := newRouter(nil, nil, true)
	for path, code := range map[string]int{"/api/player/demo?limit=200": 200, "/api/player/demo?limit=201": 400, "/api/player/": 404} {
		rr := httptest.NewRecorder()
		r.ServeHTTP(rr, httptest.NewRequest("GET", path, nil))
		if rr.Code != code {
			t.Fatal(path, rr.Code)
		}
		if code == 200 {
			var p faceit.PlayerProfile
			if err := json.Unmarshal(rr.Body.Bytes(), &p); err != nil || p.Status.Source != "demo" || p.Recent.MatchesAnalyzed != 200 || p.Recent.Analytics.EloScenarios.FinalExpected != 1550 {
				t.Fatal(err, p.Status)
			}
		}
	}
}

func TestLocalFrontend(t *testing.T) {
	r := newRouter(nil, nil, true)
	for _, origin := range []string{"http://localhost:5500", "http://127.0.0.1:5501", "http://[::1]:5500", "https://localhost.example.org", "null"} {
		req := httptest.NewRequest("GET", "/api/player/demo?limit=1", nil)
		req.Header.Set("Origin", origin)
		rr := httptest.NewRecorder()
		r.ServeHTTP(rr, req)
		if rr.Header().Get("X-Dashboard-API") != "1" {
			t.Fatal("missing Go server marker")
		}
		want := origin
		if origin == "https://localhost.example.org" || origin == "null" {
			want = ""
		}
		if got := rr.Header().Get("Access-Control-Allow-Origin"); got != want {
			t.Fatalf("origin %s got %s", origin, got)
		}
	}
}
