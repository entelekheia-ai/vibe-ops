---
"@entelekheia/vibe-ops-cli": patch
---

Moves the MCP tool shapes to Zod 4 (`zod` `^4.6.7`), which also clears a published advisory against Zod releases below 4.6.6
(memory exhaustion while validating oversized constrained collections). The schemas every tool publishes
over MCP are unchanged: under Zod 4 the SDK would have dropped `additionalProperties: false` from all of
them, so the server now declares it explicitly, and a test asserts it for every tool. An undeclared key in
a call is still stripped, as before.
