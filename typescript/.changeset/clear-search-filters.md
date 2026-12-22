---
"@coinbase/cdp-sdk": patch
---

Fixed `searchX402Resources` sending bracketed query keys for `tags`, `extensions`, and `bundleSlugs`, which caused the search API to ignore those filters.
