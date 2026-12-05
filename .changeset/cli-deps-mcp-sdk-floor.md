---
"@entelekheia/vibe-ops-cli": patch
---

Raises the dependency floors to `@modelcontextprotocol/sdk` `^1.32.2` and `@clack/prompts` `^1.9.0`.
The SDK floor matters to anyone installing the CLI with a lockfile of their own: every SDK release up to
1.31.0 carries published advisories (unbounded HTTP request bodies, bearer tokens accepted across
services, cross-origin redirects re-sending headers), and the old `^1.30.0` range let an install stay on
one of them. No behaviour of the CLI changes.
