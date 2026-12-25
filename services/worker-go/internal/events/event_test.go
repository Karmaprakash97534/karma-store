package events

import (
	"testing"
	"time"
)

func TestDecodeAndValidateAcceptsSupportedEvent(t *testing.T) {
	input := []byte(`{"event_id":"evt-1","type":"product.updated","product_id":"prod-1","occurred_at":"2026-12-25T10:00:00Z"}`)
	event, err := DecodeAndValidate(input)
	if err != nil {
		t.Fatalf("expected valid event, got %v", err)
	}
	if event.EventID != "evt-1" || event.ProductID != "prod-1" {
		t.Fatalf("unexpected event: %#v", event)
	}
	if event.OccurredAt.Location() != time.UTC {
		t.Fatalf("expected UTC timestamp, got %v", event.OccurredAt.Location())
	}
}

func TestDecodeAndValidateRejectsUnsupportedType(t *testing.T) {
	input := []byte(`{"event_id":"evt-1","type":"payment.captured","product_id":"prod-1","occurred_at":"2026-12-25T10:00:00Z"}`)
	if _, err := DecodeAndValidate(input); err == nil {
		t.Fatal("expected unsupported event type to fail")
	}
}

func TestDecodeAndValidateRejectsMissingProductID(t *testing.T) {
	input := []byte(`{"event_id":"evt-1","type":"product.created","occurred_at":"2026-12-25T10:00:00Z"}`)
	if _, err := DecodeAndValidate(input); err == nil {
		t.Fatal("expected missing product_id to fail")
	}
}

func TestProcessOnlyAcknowledgesValidation(t *testing.T) {
	result := Process(Event{EventID: "evt-2"})
	if result.Status != "validated" || result.EventID != "evt-2" {
		t.Fatalf("unexpected result: %#v", result)
	}
}
