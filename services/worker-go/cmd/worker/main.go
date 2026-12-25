package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"

	"github.com/Karmaprakash97534/karma-store/services/worker-go/internal/events"
)

func main() {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 64*1024), 1024*1024)
	writer := bufio.NewWriter(os.Stdout)
	defer writer.Flush()

	for scanner.Scan() {
		event, err := events.DecodeAndValidate(scanner.Bytes())
		var output any
		if err != nil {
			output = map[string]string{"status": "rejected", "error": err.Error()}
		} else {
			output = events.Process(event)
		}
		if err := json.NewEncoder(writer).Encode(output); err != nil {
			fmt.Fprintln(os.Stderr, "encode result:", err)
			os.Exit(1)
		}
	}
	if err := scanner.Err(); err != nil {
		fmt.Fprintln(os.Stderr, "read input:", err)
		os.Exit(1)
	}
}
