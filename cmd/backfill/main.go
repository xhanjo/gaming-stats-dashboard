package main

import (
	"context"
	"flag"
	"log"
	"os"
	"time"

	"github.com/joho/godotenv"
	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
	"github.com/xhanjo/gaming-stats-dashboard/internal/storage"
)

func main() {
	nickname := flag.String("player", "", "Cached FACEIT nickname")
	path := flag.String("db", "stats.db", "Existing dashboard database")
	flag.Parse()
	_ = godotenv.Load()
	key := os.Getenv("FACEIT_API_KEY")
	if *nickname == "" || key == "" {
		log.Fatal("Specify -player and FACEIT_API_KEY")
	}
	if _, err := os.Stat(*path); err != nil {
		log.Fatal(err)
	}
	db, err := storage.New(*path)
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	p, err := db.GetPlayer(ctx, *nickname)
	if err != nil {
		log.Fatal(err)
	}
	if p.Recent == nil {
		log.Fatal("No archived matches")
	}
	ms := p.Recent.MatchHistory
	missing := 0
	for _, m := range ms {
		if m.Peers == nil {
			missing++
		}
	}
	log.Printf("%s: %d archived, %d missing details", p.Nickname, len(ms), missing)
	if missing == 0 {
		return
	}
	details := faceit.NewClient(key).MissingStyleDetails(ctx, p.PlayerID, ms)
	count, err := db.FillStyleDetails(ctx, p.PlayerID, details)
	if err != nil {
		log.Fatal(err)
	}
	p, err = db.GetPlayer(ctx, *nickname)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("Updated %d, activity %d, style %d, stability %d", count, p.Recent.Activity.TotalMatches, p.Recent.Analytics.Playstyle.StyleMatches, p.Recent.Analytics.Stability.SampleSize)
	if count < missing {
		log.Fatal("Some details unavailable")
	}
}
