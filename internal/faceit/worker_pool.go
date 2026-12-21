package faceit

import (
	"context"
	"fmt"
	"sync"
	"time"
)

func (c *Client) CalculateRecentForm(ctx context.Context, playerID string, limit int, currentElo int, archive ...PlayerMatchStats) (*RecentForm, error) {
	matchItems, err := c.GetPlayerMatchHistory(ctx, playerID, limit)
	if err != nil && len(matchItems) == 0 {
		return nil, err
	}
	if len(matchItems) == 0 {
		return &RecentForm{}, nil
	}
	formHistory := c.matchDetails(ctx, playerID, matchItems, archive)
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	form := CalculateStatsFromHistory(formHistory, currentElo)
	if form == nil {
		form = &RecentForm{}
	}
	form.Found = len(matchItems)
	form.Latest = matchItems[0]
	if len(formHistory) != len(matchItems) && err == nil {
		err = fmt.Errorf("processed %d of %d matches", len(formHistory), len(matchItems))
	}
	return form, err
}

// MissingStyleDetails reuses the throttled pool without requesting history again.
func (c *Client) MissingStyleDetails(ctx context.Context, playerID string, archive []PlayerMatchStats) []PlayerMatchStats {
	var items []MatchHistoryItem
	for _, m := range archive {
		if m.MatchId != "" && m.Peers == nil {
			items = append(items, MatchHistoryItem{MatchID: m.MatchId, StartedAt: ExtractMatchTimestamp(m)})
		}
	}
	return c.matchDetails(ctx, playerID, items, nil)
}

func (c *Client) matchDetails(ctx context.Context, playerID string, matchItems []MatchHistoryItem, archive []PlayerMatchStats) []PlayerMatchStats {
	type matchJob struct {
		index int
		item  MatchHistoryItem
	}
	type matchResult struct {
		index int
		stats *PlayerMatchStats
		err   error
	}

	jobs := make(chan matchJob, len(matchItems))
	results := make(chan matchResult, len(matchItems))

	var wg sync.WaitGroup

	for w := 1; w <= numWorkers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			timer := time.NewTimer(workerThrottle)
			defer timer.Stop()
			if !timer.Stop() {
				select {
				case <-timer.C:
				default:
				}
			}

			for job := range jobs {
				select {
				case <-ctx.Done():
					return
				default:
				}

				timer.Reset(workerThrottle)
				select {
				case <-ctx.Done():
					if !timer.Stop() {
						select {
						case <-timer.C:
						default:
						}
					}
					return
				case <-timer.C:
				}

				stats, err := c.GetMatchStatsForPlayer(ctx, job.item.MatchID, playerID)
				if err == nil && stats != nil {
					stats.CreatedAt1 = job.item.StartedAt
					stats.Mode = job.item.mode()
				}

				results <- matchResult{index: job.index, stats: stats, err: err}
			}
		}()
	}

	cached := make(map[string]*PlayerMatchStats)
	for i := range archive {
		m := &archive[i]
		if _, ok := number(m.ADR); ok && m.Peers != nil && outcome(*m) != "" && m.Kills != "" && m.Deaths != "" && m.KRRatio != "" && m.HeadshotsPc != "" && m.Assists != "" && m.Map != "" && m.Score != "" {
			cached[m.MatchId] = m
		}
	}
	for i, item := range matchItems {
		if old := cached[item.MatchID]; old != nil {
			reused := *old
			reused.CreatedAt1 = item.StartedAt
			reused.Mode = item.mode()
			results <- matchResult{index: i, stats: &reused}
			continue
		}
		jobs <- matchJob{index: i, item: item}
	}
	close(jobs)

	go func() {
		wg.Wait()
		close(results)
	}()

	orderedHistory := make([]*PlayerMatchStats, len(matchItems))
	for res := range results {
		if res.err == nil && res.stats != nil {
			orderedHistory[res.index] = res.stats
		}
	}

	var formHistory []PlayerMatchStats
	for _, stats := range orderedHistory {
		if stats == nil {
			continue
		}
		formHistory = append(formHistory, *stats)
	}

	return MergeMatchHistories(formHistory)
}
