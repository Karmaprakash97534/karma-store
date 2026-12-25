package events

import (
	"encoding/json"
	"errors"
	"strings"
	"time"
)

type Event struct {
	EventID   string    `json:"event_id"`
	Type      string    `json:"type"`
	ProductID string    `json:"product_id"`
	OccurredAt time.Time `json:"occurred_at"`
}

type Result struct {
	EventID string `json:"event_id"`
	Status  string `json:"status"`
}

func DecodeAndValidate(line []byte) (Event, error) {
	var event Event
	if err := json.Unmarshal(line, &event); err != nil {
		return Event{}, err
	}
	if strings.TrimSpace(event.EventID) == "" {
		return Event{}, errors.New("event_id is required")
	}
	switch event.Type {
	case "product.created", "product.updated", "product.archived":
	default:
		return Event{}, errors.New("unsupported event type")
	}
	if strings.TrimSpace(event.ProductID) == "" {
		return Event{}, errors.New("product_id is required")
	}
	if event.OccurredAt.IsZero() {
		return Event{}, errors.New("occurred_at is required")
	}
	return event, nil
}

func Process(event Event) Result {
	// Deliberately acknowledge only. A durable queue and idempotent handlers
	// must be configured before any side-effecting consumer is introduced.
	return Result{EventID: event.EventID, Status: "validated"}
}
