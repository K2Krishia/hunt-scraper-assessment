# VBPC Practitioner Scraper (Assessment)

This solution uses Node.js + Playwright to automate the Practitioner Search UI and extract detail-page information into `output.json`.

## Why browser automation (not raw HTTP scraping)?

The public VBA page links into BAMS (`bams.vba.vic.gov.au`), where search results are rendered dynamically and detail links are generated in-page.
Using Playwright is the most reliable time-boxed approach because it interacts with the real UI and then follows each practitioner detail link.

## Setup

```bash
npm install
npx playwright install chromium
```

## Run

```bash
npm run scrape
```

Run with a custom practitioner name:

```bash
node src/scrape.js --name "J. HUTCHINSON PTY. LTD."
```

Debug mode (opens browser):

```bash
npm run scrape:debug
```

Debug mode with custom name:

```bash
node src/scrape.js --debug --name "ACME BUILDING PTY. LTD."
```

## Output

- File: `output.json`
- Structure:
  - metadata (`scraped_at`, `source`, `query`, `results_count`)
  - `results[]` containing one object per search result
  - each result includes:
    - `result_card` (class, status, phone, type from search result card)
    - `detail_url`
    - `extracted_fields` (name, address, contact number, registration blocks)

## Scope and assumptions

- Search input used: `J. HUTCHINSON PTY. LTD.`
- You can override the search term with `--name`.
- Expected result count is exactly 2; script throws if it finds a different number.
- "Relevant details" are interpreted as page-visible licence holder attributes (class, status, registration numbers, dates, contact/address).
- Each of the two search results is opened via its own detail link URL.
- The two detail pages currently surface the same practitioner-level registration information; this is preserved as returned by the source.

## TODO / next steps (if more time)

- Add schema normalization for long-term stability if field labels change.
- Add retry/backoff and screenshot-on-failure for better diagnostics.
- Add automated test fixtures using stored HTML snapshots.
- Add CLI args for query term and output filename.
