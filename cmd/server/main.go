package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/joho/godotenv"

	"github.com/xhanjo/gaming-stats-dashboard/internal/faceit"
	"github.com/xhanjo/gaming-stats-dashboard/internal/handlers"
	"github.com/xhanjo/gaming-stats-dashboard/internal/storage"
)

func main() {
	demo := flag.Bool("demo", false, "Локальна демонстрація без FACEIT")
	flag.Parse()
	err := godotenv.Load()
	if err != nil {
		log.Println("WARN: файл .env не знайдено, використовуються системні змінні...")
	}

	apiKey := os.Getenv("FACEIT_API_KEY")
	if !*demo && apiKey == "" {
		log.Fatal("Критична помилка: FACEIT_API_KEY не знайдено!")
	}

	path := "stats.db"
	if *demo {
		path = ":memory:"
	}
	db, err := storage.New(path)
	if err != nil {
		log.Fatal(err)
	}
	if err := db.InitTable(context.Background()); err != nil {
		log.Fatal(err)
	}

	log.Println("INFO: База даних SQLite успішно підключена!")

	port := os.Getenv("PORT")
	if port == "" {
		port = ":8080"
	} else if port[0] != ':' {
		port = ":" + port
	}

	if *demo {
		port = "127.0.0.1" + port
	}
	client := faceit.NewClient(apiKey)
	r := newRouter(db, client, *demo)
	trackCtx, stopTracking := context.WithCancel(context.Background())
	tracked := make(chan struct{})
	go func() {
		defer close(tracked)
		if name := strings.TrimSpace(os.Getenv("FACEIT_TRACK_PLAYER")); !*demo && name != "" {
			handlers.TrackElo(trackCtx, client, db, name)
		}
	}()
	srv := &http.Server{
		Addr:              port,
		Handler:           r,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	stopChan := make(chan os.Signal, 1)
	signal.Notify(stopChan, os.Interrupt, syscall.SIGTERM)

	go func() {
		log.Printf("INFO: Відкрийте http://127.0.0.1%s/ у браузері", strings.TrimPrefix(port, "127.0.0.1"))
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("Критична помилка сервера: %v", err)
		}
	}()

	<-stopChan
	stopTracking()
	<-tracked
	log.Println("\nОтримано сигнал зупинки (Ctrl+C). Починаємо Graceful Shutdown...")

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	if err := srv.Shutdown(ctx); err != nil {
		log.Printf("Помилка під час зупинки HTTP-сервера: %v", err)
	} else {
		log.Println("HTTP-сервер успішно зупинено (нові запити відхилено).")
	}

	log.Println("Зберігаємо кеш та закриваємо з'єднання з базою даних SQLite...")
	if err := db.Close(); err != nil {
		log.Printf("ERROR: Помилка закриття БД: %v", err)
	} else {
		log.Println("Базу даних закрито успішно. Ваші дані в безпеці!")
	}

	log.Println("Програму успішно завершено.")
}

func newRouter(db handlers.Database, client *faceit.Client, demo bool) http.Handler {
	r := chi.NewRouter()
	r.Use(localFrontend)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	if demo {
		r.Get("/", func(w http.ResponseWriter, r *http.Request) {
			if r.URL.RawQuery == "" {
				http.Redirect(w, r, "/?player=Demo", http.StatusFound)
				return
			}
			http.ServeFile(w, r, "frontend/index.html")
		})
		r.Get("/api/player/{nickname}", demoReport)
	} else {
		r.Get("/api/player/{nickname}", handlers.GetPlayerStats(db, client))
	}
	fs := http.FileServer(http.Dir("./frontend"))
	r.Handle("/*", http.StripPrefix("/", fs))
	return r
}

func demoReport(w http.ResponseWriter, r *http.Request) {
	n := 30
	if raw := r.URL.Query().Get("limit"); raw != "" {
		v, err := strconv.Atoi(raw)
		if err != nil || v < 1 || v > 200 {
			http.Error(w, "invalid limit", 400)
			return
		}
		n = v
	}
	if chi.URLParam(r, "nickname") == "empty" {
		n = 0
	}
	handlers.WriteDemo(w, n)
}

// Live Server may serve the UI on another loopback port during development.
func localFrontend(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Dashboard-API", "1")
		if r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/api/player/") {
			w.Header().Add("Vary", "Origin")
			origin := r.Header.Get("Origin")
			if u, err := url.Parse(origin); err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.User == nil && u.Path == "" && (u.Hostname() == "127.0.0.1" || u.Hostname() == "localhost" || u.Hostname() == "::1") {
				w.Header().Set("Access-Control-Allow-Origin", origin)
			}
		}
		next.ServeHTTP(w, r)
	})
}
