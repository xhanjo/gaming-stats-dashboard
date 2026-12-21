package storage

import (
	"context"
	"encoding/json"

	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
)

// Expire only the verified window. Keep the archive for reuse and fallback.
func (s *Storage) ExpireStaleWindow(ctx context.Context, player string, o faceit.EloObservation) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM history_windows WHERE player_id=? AND
 (json_extract(ids,'$[0]') IS NOT ? OR
 (SELECT cs2_elo FROM players WHERE player_id=?) != ?)`, player, o.MatchID, player, o.Elo)
	return err
}

// Preserve the earliest eligible sample even when requests finish out of order.
func (s *Storage) SaveObservation(ctx context.Context, player string, o faceit.EloObservation) error {
	_, err := s.db.ExecContext(ctx, `INSERT INTO elo_observations
 (player_id,match_id,finished_at,observed_at,elo,source) VALUES(?,?,?,?,?,?)
 ON CONFLICT(player_id,match_id) DO UPDATE SET observed_at=excluded.observed_at,
 elo=excluded.elo, finished_at=excluded.finished_at, source=excluded.source
 WHERE excluded.observed_at < elo_observations.observed_at`, player, o.MatchID, o.FinishedAt, o.ObservedAt, o.Elo, o.Source)
	return err
}

func (s *Storage) AttachObservations(ctx context.Context, player string, matches []faceit.PlayerMatchStats) error {
	ids := make([]string, len(matches))
	index := make(map[string]int, len(matches))
	for i, m := range matches {
		matches[i].Observation = nil
		ids[i] = m.MatchId
		index[m.MatchId] = i
	}
	data, err := json.Marshal(ids)
	if err != nil {
		return err
	}
	rows, err := s.db.QueryContext(ctx, `SELECT match_id,finished_at,observed_at,elo,source
 FROM elo_observations WHERE player_id=? AND match_id IN (SELECT value FROM json_each(?))`, player, string(data))
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var o faceit.EloObservation
		if err := rows.Scan(&o.MatchID, &o.FinishedAt, &o.ObservedAt, &o.Elo, &o.Source); err != nil {
			return err
		}
		matches[index[o.MatchID]].Observation = &o
	}
	return rows.Err()
}
