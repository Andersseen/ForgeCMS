---
'@forge-cms/agent': patch
---

The Agent Kit's MCP server now validates tool input with zod 4.6.7 (was 3.25.76), which carries the fix for
GHSA-mrhx-c7xc-m3w5 (memory exhaustion while validating oversized constrained collections). zod is an internal
dependency: no exported type or tool schema changes.
