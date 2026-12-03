// Command shop is the command line entry point.
package main

import (
	"fmt"
	"log"
	"os"

	"example.com/shop/app"
	"example.com/shop/services"
)

func init() {
	log.SetFlags(0)
}

func main() {
	application := app.Create()
	if len(os.Args) > 2 && os.Args[1] == "order" {
		summary, err := application.Place(os.Args[2], []services.Item{{SKU: "book", Quantity: 1, Price: 10}})
		if err != nil {
			log.Fatal(err)
		}
		fmt.Println(summary)
		return
	}
	fmt.Println(application.Report())
}
