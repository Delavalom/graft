# Numbers on the Graft cards

Every number on a card in `brand/cards.html`, with where it comes from and how to check it.
Measured on 2026-12-06 at commit `28acd1e` (Go 1.26.2, macOS arm64). Recount before you reuse a card after big changes.

| Number | Card line | Source | How to check |
|---|---|---|---|
| **4** | "Works with 4 AI companies" (OpenAI, Anthropic, Google, Amazon) | README: "Multi-provider support (OpenAI, Anthropic, Google Gemini, AWS Bedrock)"; one package each under `provider/` | `ls -d provider/*/` → `anthropic bedrock google openai` |
| **0** | "Needs 0 of their add-on kits" | README: "zero vendor SDK dependencies"; `go.mod` requires only `go.opentelemetry.io/otel*` modules; providers call the APIs with `net/http` | `cat go.mod` |
| **179** | "179 tests pass with no AI account" | Top-level tests reported as `pass` by `go test -json ./...` with no API key set (0 fail, 0 skip) | `go test -json ./... \| grep -c '"Action":"pass","Package":"[^"]*","Test":"[^/"]*","Elapsed"'` |
| **14** | "14 examples, ready to run today" | README "Examples" table; one folder each under `examples/` | `ls examples \| wc -l` |

