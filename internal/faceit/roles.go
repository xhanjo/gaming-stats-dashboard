package faceit

import "strconv"

func countField(s string) (int, bool) {
	n, err := strconv.Atoi(s)
	return n, err == nil && n >= 0
}

func (u *UtilityTotals) add(m PlayerMatchStats) bool {
	damage, a := countField(m.DamageUtility)
	throws, b := countField(m.UtilityThrows)
	hits, c := countField(m.UtilityHits)
	flashes, d := countField(m.FlashHits)
	if !a || !b || !c || !d || hits > throws {
		return false
	}
	u.Players++
	u.Damage += damage
	u.Throws += throws
	u.Hits += hits
	u.Flashes += flashes
	return true
}
