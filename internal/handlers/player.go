package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
)

type Database interface {
	SaveObservation(context.Context, string, faceit.EloObservation) error
	AttachObservations(context.Context, string, []faceit.PlayerMatchStats) error
	GetPlayer(ctx context.Context, nickname string) (*faceit.PlayerProfile, error)
	SavePlayer(ctx context.Context, profile *faceit.PlayerProfile) error
}

type FaceitService interface {
	GetPlayerProfile(ctx context.Context, nickname string) (*faceit.PlayerProfile, error)
	GetCS2Stats(ctx context.Context, playerID string) (*faceit.CS2Stats, error)
	CalculateRecentForm(ctx context.Context, playerID string, limit, currentElo int, archive ...faceit.PlayerMatchStats) (*faceit.RecentForm, error)
}

const (
	defaultMatchLimit = 30
	maxMatchLimit     = 200
)

type errorResponse struct {
	Error string `json:"error"`
}

func writeJSONError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(errorResponse{Error: message})
}

type lookupKey struct {
	nickname string
	limit    int
}
type lookup struct {
	done      chan struct{}
	code      int
	data      any
	cancelled bool
}

func GetPlayerStats(db Database, faceitSvc FaceitService) http.HandlerFunc {
	var mu sync.Mutex
	active := make(map[lookupKey]*lookup)
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")

		ctx, cancel := context.WithTimeout(r.Context(), 50*time.Second)
		defer cancel()

		nickname := chi.URLParam(r, "nickname")
		if nickname == "" {
			writeJSONError(w, http.StatusBadRequest, "Будь ласка, вкажіть параметр nickname")
			return
		}

		limitStr := r.URL.Query().Get("limit")
		limit := defaultMatchLimit
		if limitStr != "" {
			l, err := strconv.Atoi(limitStr)
			if err != nil || l <= 0 || l > maxMatchLimit {
				writeJSONError(w, http.StatusBadRequest, fmt.Sprintf("Параметр limit має бути числом від 1 до %d", maxMatchLimit))
				return
			}
			limit = l
		}

		key := lookupKey{nickname, limit}
		for {
			mu.Lock()
			call := active[key]
			owner := call == nil
			if owner {
				call = &lookup{done: make(chan struct{})}
				active[key] = call
			}
			mu.Unlock()
			if owner {
				func() {
					defer func() {
						mu.Lock()
						delete(active, key)
						call.cancelled = ctx.Err() != nil || call.code == 0
						close(call.done)
						mu.Unlock()
					}()
					call.code, call.data = loadProfile(ctx, db, faceitSvc, nickname, limit)
				}()
			} else {
				select {
				case <-call.done:
					if call.cancelled {
						if ctx.Err() != nil {
							writeJSONError(w, 504, "Час очікування вичерпано")
							return
						}
						continue
					}
				case <-ctx.Done():
					writeJSONError(w, 504, "Час очікування вичерпано")
					return
				}
			}
			w.WriteHeader(call.code)
			if err := json.NewEncoder(w).Encode(call.data); err != nil {
				log.Printf("send report: %v", err)
			}
			return
		}
	}
}

func loadProfile(ctx context.Context, db Database, faceitSvc FaceitService, nickname string, limit int) (int, any) {
	makeReport := func(p faceit.PlayerProfile, matches []faceit.PlayerMatchStats, status faceit.ReportStatus) *faceit.PlayerProfile {
		window := append([]faceit.PlayerMatchStats(nil), matches[:min(limit, len(matches))]...)
		// Complete refreshes and cache hits already carry the merged archive.
		full := window
		if p.Recent != nil && len(p.Recent.MatchHistory) > len(window) {
			full = append([]faceit.PlayerMatchStats(nil), p.Recent.MatchHistory...)
		}
		if err := db.AttachObservations(ctx, p.PlayerID, full); err != nil {
			log.Printf("read Elo observations: %v", err)
		}
		if len(full) > len(window) {
			byID := make(map[string]*faceit.EloObservation)
			for _, m := range full {
				if m.Observation != nil {
					byID[m.MatchId] = m.Observation
				}
			}
			for i := range window {
				window[i].Observation = byID[window[i].MatchId]
			}
			p.Archive = faceit.CalculateStatsFromHistory(full, p.Games["cs2"].FaceitElo)
		}
		return report(p, window, status)
	}
	cached, dbErr := db.GetPlayer(ctx, nickname)
	if dbErr != nil {
		cached = nil
	}
	if matches, ok := cachedWindow(cached, limit); ok {
		return 200, makeReport(*cached, matches, faceit.ReportStatus{Source: "cache", Requested: limit, Found: len(matches), HistoryUpdated: cached.LastUpdated})
	}
	status := faceit.ReportStatus{Source: "faceit", Requested: limit}
	fallback := func() *faceit.PlayerProfile {
		if cached == nil || cached.Recent == nil || len(cached.Recent.MatchHistory) == 0 {
			return nil
		}
		status.Source = "fallback"
		status.Partial = true
		status.HistoryUpdated = cached.LastUpdated
		return makeReport(*cached, cached.Recent.MatchHistory, status)
	}
	requested := time.Now()
	profile, err := faceitSvc.GetPlayerProfile(ctx, nickname)
	if errors.Is(err, faceit.ErrNotFound) {
		return 404, errorResponse{fmt.Sprintf("Гравця '%s' не знайдено на Faceit", nickname)}
	}
	if err != nil || profile == nil {
		if p := fallback(); p != nil {
			return 200, p
		}
		return 500, errorResponse{"Помилка зв’язку з FACEIT API"}
	}
	if cached != nil && cached.PlayerID != profile.PlayerID {
		cached = nil
	}
	profile.LastUpdated = time.Now().UTC()
	stats, statsErr := faceitSvc.GetCS2Stats(ctx, profile.PlayerID)
	profile.Stats = stats
	if statsErr != nil {
		status.StatsUnavailable = true
		if cached != nil {
			profile.Stats = cached.Stats
		}
	}
	elo := profile.Games["cs2"].FaceitElo
	var archive []faceit.PlayerMatchStats
	if cached != nil && cached.Recent != nil {
		archive = cached.Recent.MatchHistory
	}
	form, err := faceitSvc.CalculateRecentForm(ctx, profile.PlayerID, limit, elo, archive...)
	var matches []faceit.PlayerMatchStats
	if form != nil {
		if o := form.Latest.Observation(elo, requested, profile.LastUpdated); o != nil && profile.PlayerID != "" {
			if err := db.SaveObservation(ctx, profile.PlayerID, *o); err != nil {
				log.Printf("save Elo observation: %v", err)
			}
		}
		matches = faceit.MergeMatchHistories(form.MatchHistory)
		status.Found = max(form.Found, len(matches))
	}
	status.Partial = err != nil || form == nil || len(matches) < status.Found
	if status.Partial {
		if len(matches) == 0 {
			if p := fallback(); p != nil {
				return 200, p
			}
			return 503, errorResponse{"Не вдалося отримати історію матчів FACEIT"}
		}
		if cached != nil {
			status.HistoryUpdated = cached.LastUpdated
			profile.Recent = &faceit.RecentForm{MatchHistory: faceit.MergeMatchHistories(matches, archive)}
		}
	} else {
		status.HistoryUpdated = time.Now().UTC()
		profile.Exhausted = len(matches) < limit
		for _, m := range matches {
			profile.Window = append(profile.Window, m.MatchId)
		}
		profile.Recent = faceit.CalculateStatsFromHistory(faceit.MergeMatchHistories(matches, archive), elo)
		if !status.StatsUnavailable && len(matches) > 0 {
			if err := db.SavePlayer(ctx, profile); err != nil {
				log.Printf("save player: %v", err)
			}
		}
	}
	return 200, makeReport(*profile, matches, status)
}

// Only IDs confirmed by the last complete fetch are eligible for a fresh report.
func cachedWindow(p *faceit.PlayerProfile, limit int) ([]faceit.PlayerMatchStats, bool) {
	if p == nil || p.Recent == nil || len(p.Window) == 0 || time.Since(p.LastUpdated) >= time.Hour || time.Since(p.LastUpdated) < 0 || (!p.Exhausted && len(p.Window) < limit) {
		return nil, false
	}
	byID := make(map[string]faceit.PlayerMatchStats)
	for _, m := range p.Recent.MatchHistory {
		byID[m.MatchId] = m
	}
	var matches []faceit.PlayerMatchStats
	for _, id := range p.Window[:min(limit, len(p.Window))] {
		m, ok := byID[id]
		if !ok || m.Peers == nil {
			return nil, false
		}
		matches = append(matches, m)
	}
	return matches, true
}

func report(p faceit.PlayerProfile, matches []faceit.PlayerMatchStats, status faceit.ReportStatus) *faceit.PlayerProfile {
	matches = matches[:min(status.Requested, len(matches))]
	if status.Source != "fallback" {
		status.Processed = len(matches)
	}
	p.Status = status
	p.Recent = faceit.CalculateStatsFromHistory(matches, p.Games["cs2"].FaceitElo)
	return &p
}
