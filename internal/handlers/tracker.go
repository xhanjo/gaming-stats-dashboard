package handlers

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
)

type trackingStore interface {
	SaveObservation(context.Context, string, faceit.EloObservation) error
	ExpireStaleWindow(context.Context, string, faceit.EloObservation) error
}

type tracker struct {
	client                        *faceit.Client
	store                         trackingStore
	nickname, playerID, lastMatch string
}

func TrackElo(ctx context.Context, client *faceit.Client, store trackingStore, nickname string) {
	t := tracker{client: client, store: store, nickname: nickname}
	ticker := time.NewTicker(5 * time.Minute)
	defer ticker.Stop()
	for {
		poll, cancel := context.WithTimeout(ctx, 40*time.Second)
		err := t.check(poll)
		cancel()
		if err != nil && ctx.Err() == nil {
			log.Printf("Elo tracker: %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (t *tracker) check(ctx context.Context) error {
	if t.playerID == "" {
		p, err := t.client.GetPlayerProfile(ctx, t.nickname)
		if err != nil {
			return err
		}
		if p.PlayerID == "" {
			return fmt.Errorf("missing FACEIT player ID")
		}
		t.playerID = p.PlayerID
	}
	items, err := t.client.GetPlayerMatchHistory(ctx, t.playerID, 1)
	if err != nil || len(items) == 0 {
		return err
	}
	head := items[0]
	start := time.Now()
	if head.MatchID == t.lastMatch || !head.ReadyForObservation(start) {
		return nil
	}
	p, err := t.client.ProfileByID(ctx, t.playerID)
	if err != nil {
		return err
	}
	o := head.Observation(p.Games["cs2"].FaceitElo, start, time.Now())
	if o == nil {
		return fmt.Errorf("missing CS2 rating")
	}
	// A game may have finished while the profile was being fetched.
	items, err = t.client.GetPlayerMatchHistory(ctx, t.playerID, 1)
	if err != nil || len(items) == 0 || items[0].MatchID != head.MatchID || items[0].FinishedAt != head.FinishedAt || !items[0].ReadyForObservation(start) {
		return err
	}
	if err = t.store.SaveObservation(ctx, t.playerID, *o); err != nil {
		return err
	}
	if err = t.store.ExpireStaleWindow(ctx, t.playerID, *o); err != nil {
		return err
	}
	t.lastMatch = head.MatchID
	log.Printf("Elo tracker: %s, %d Elo, %s", p.Nickname, o.Elo, o.MatchID)
	return nil
}
