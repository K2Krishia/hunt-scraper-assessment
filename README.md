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

Run with a custom output filename:

```bash
node src/scrape.js --name "J. HUTCHINSON PTY. LTD." --out output-custom.json
```

Debug mode (opens browser):

```bash
npm run scrape:debug
```

Debug mode with custom name:

```bash
node src/scrape.js --debug --name "ACME BUILDING PTY. LTD."
```

Debug mode with custom name and output file:

```bash
node src/scrape.js --debug --name "ACME BUILDING PTY. LTD." --out acme.json
```

## Output

- File: `output.json`
- JSON structure:

```json
{
  "scraped_at": "2026-03-10T19:56:28+08:00",
  "source": "https://bams.vba.vic.gov.au/bams/s/practitioner-search",
  "query": {
    "practitioner_name": "J. HUTCHINSON PTY. LTD."
  },
  "search_summary": "Found 2 practitioners (only up to 50 results shown per page)...",
  "results_count": 2,
  "results": [
    {
      "result_card": {
        "result_class": "Commercial Builder - Unlimited",
        "result_status": "Current",
        "result_phone": "0733355000",
        "result_registration_number": "CCB-U 61077",
        "result_type": "Victorian practitioner"
      },
      "detail_url": "https://bams.vba.vic.gov.au/bams/s/practitioner-detail?...",
      "page_title": "Practitioner Detail",
      "heading": "Register of Building Practitioners",
      "extracted_fields": {
        "practitioner_name": "J. HUTCHINSON PTY. LTD.",
        "business_address": "584 Milton Road Toowong QLD 4066",
        "contact_number": "0733355000",
        "registrations": [
          {
            "class": "Commercial Builder - Unlimited",
            "status": "Current",
            "registration_number": "CCB-U 61077",
            "commenced": "19/12/2018",
            "anniversary": "19/12/2026",
            "expires": "19/12/2028"
          }
        ]
      },
      "additional_text": "First 1200 chars of cleaned detail-page body text"
    }
  ],
  "notes": [
    "Extraction notes and assumptions"
  ]
}
```

- Field notes:
  - `scraped_at`: Local timestamp with timezone offset.
  - `source`: Search page URL used by the scraper.
  - `query.practitioner_name`: Name sent to the practitioner-name input field.
  - `search_summary`: Raw summary line shown on the result page.
  - `results_count`: Number of unique detail URLs collected.
  - `results[]`: One object per unique search result link.
  - `result_card`: Data parsed from the search result card before opening detail page.
  - `detail_url`: Practitioner detail page URL extracted from the result anchor.
  - `page_title` / `heading`: Basic page metadata from the detail page.
  - `extracted_fields`: Structured values parsed from detail-page text.
  - `extracted_fields.registrations[]`: Registration blocks parsed from the detail page.
  - `additional_text`: Short raw context snapshot used as fallback reference.
  - `notes[]`: Human-readable assumptions about extraction behavior.

## Scope and assumptions

- Search input used: `J. HUTCHINSON PTY. LTD.`
- Search input can be overridden with `--name`.
- Output filename can be overridden with `--out`.
- Expected result count is exactly 2; script throws if it finds a different number.
- "Relevant details" are interpreted as page-visible licence holder attributes (class, status, registration numbers, dates, contact/address).
- Each of the two search results is opened via its own detail link URL.
- The two detail pages currently surface the same practitioner-level registration information; this is preserved as returned by the source.

## TODO / next steps (if more time)

- Make output keys more consistent even if website labels change.
- Add simple retry logic if the page is slow or temporarily fails.
- Save a screenshot automatically when scraping fails.
- Add basic tests using saved sample pages.
