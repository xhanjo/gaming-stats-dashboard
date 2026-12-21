package storage

import (
	"context"
	"encoding/json"

	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
)

// Fill only legacy style fields, preserving the current window, timestamps
// and any other fields added by newer clients during the download.
func (s *Storage) FillStyleDetails(ctx context.Context, playerID string, details []faceit.PlayerMatchStats) (int, error) {
	byID := make(map[string]faceit.PlayerMatchStats)
	for _, m := range details {
		if m.Peers != nil && m.Peers.Players > 0 && m.Rounds != "" {
			byID[m.MatchId] = m
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	var raw string
	if err = tx.QueryRowContext(ctx, "SELECT recent_history FROM players WHERE player_id=?", playerID).Scan(&raw); err != nil {
		return 0, err
	}
	var rows []map[string]json.RawMessage
	if err = json.Unmarshal([]byte(raw), &rows); err != nil {
		return 0, err
	}
	updated := 0
	for _, row := range rows {
		var id string
		if err = json.Unmarshal(row["Match Id"], &id); err != nil {
			return 0, err
		}
		m, ok := byID[id]
		if !ok || (row["peers"] != nil && string(row["peers"]) != "null") {
			continue
		}
		values := map[string]any{
			"rounds": m.Rounds, "peers": m.Peers, "Entry Count": m.Entries, "Entry Wins": m.EntryWins,
			"1v1Count": m.OneCount, "1v1Wins": m.OneWins, "1v2Count": m.TwoCount, "1v2Wins": m.TwoWins,
			"Utility Damage": m.DamageUtility, "Utility Count": m.UtilityThrows, "Utility Successes": m.UtilityHits,
			"Flash Successes": m.FlashHits, "Sniper Kills": m.SniperKills,
		}
		for key, v := range values {
			if v == "" || (len(row[key]) != 0 && string(row[key]) != `""` && string(row[key]) != "null") {
				continue
			}
			row[key], err = json.Marshal(v)
			if err != nil {
				return 0, err
			}
		}
		updated++
	}
	if updated == 0 {
		return 0, nil
	}
	data, err := json.Marshal(rows)
	if err != nil {
		return 0, err
	}
	if _, err = tx.ExecContext(ctx, "UPDATE players SET recent_history=? WHERE player_id=?", string(data), playerID); err != nil {
		return 0, err
	}
	return updated, tx.Commit()
}
