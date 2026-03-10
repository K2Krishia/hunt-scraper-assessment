const fs = require("fs/promises");
const path = require("path");
const { chromium } = require("playwright");

const TARGET_URL = "https://bams.vba.vic.gov.au/bams/s/practitioner-search";
const DEFAULT_PRACTITIONER_NAME = "J. HUTCHINSON PTY. LTD.";
const DEFAULT_OUTPUT_FILE = path.join(process.cwd(), "output.json");

function formatLocalIso(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());

  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = pad(Math.floor(absOffset / 60));
  const offsetMins = pad(absOffset % 60);

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offsetHours}:${offsetMins}`;
}

function parseArgs(argv) {
  const args = {
    debug: false,
    practitionerName: DEFAULT_PRACTITIONER_NAME,
    outputFile: DEFAULT_OUTPUT_FILE
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === "--debug") {
      args.debug = true;
      continue;
    }

    if (arg === "--name") {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error("Missing value for --name. Example: --name \"J. HUTCHINSON PTY. LTD.\"");
      }
      args.practitionerName = next;
      i += 1;
      continue;
    }

    if (arg.startsWith("--name=")) {
      const value = arg.slice("--name=".length);
      if (!value) {
        throw new Error("Missing value for --name. Example: --name \"J. HUTCHINSON PTY. LTD.\"");
      }
      args.practitionerName = value;
      continue;
    }

    if (arg === "--out") {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error("Missing value for --out. Example: --out output-custom.json");
      }
      args.outputFile = path.isAbsolute(next) ? next : path.join(process.cwd(), next);
      i += 1;
      continue;
    }

    if (arg.startsWith("--out=")) {
      const value = arg.slice("--out=".length);
      if (!value) {
        throw new Error("Missing value for --out. Example: --out output-custom.json");
      }
      args.outputFile = path.isAbsolute(value) ? value : path.join(process.cwd(), value);
    }
  }

  return args;
}

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function parseResultCard(cardText) {
  const raw = String(cardText || "");
  const lines = raw
    .split(/\r?\n/)
    .map((line) => cleanText(line))
    .filter(Boolean);
  const text = cleanText(raw);
  const out = {};

  const classLine = lines.find((line) => /Builder\s*-\s*Unlimited/i.test(line));
  if (classLine) out.result_class = classLine;

  const statusMatch = text.match(/Status\s*(Current|In-Effect|Inactive|Cancelled|Suspended)/i);
  if (statusMatch) out.result_status = cleanText(statusMatch[1]);

  const phoneMatch = text.match(/Phone Number\s*([0-9\s]+)/i);
  if (phoneMatch) out.result_phone = cleanText(phoneMatch[1]);

  const regPatterns = [
    /Registration\s*Number\s*\/\s*ADR\s*number\s*([A-Z]{2,5}-?[A-Z]?\s*\d{3,8})/i,
    /Registration\s*Number\s*\/\s*ADR\s*([A-Z]{2,5}-?[A-Z]?\s*\d{3,8})\s*number/i,
    /Registration\s*Number\s*\/\s*ADR(?:\s*number)?\s*([A-Z]{2,5}-?[A-Z]?\s*\d{3,8})/i
  ];
  let regValue = "";
  for (const pattern of regPatterns) {
    const match = text.match(pattern);
    if (match) {
      regValue = cleanText(match[1]);
      break;
    }
  }

  if (!regValue) {
    for (const line of lines) {
      const tokenMatch = line.match(/\b[A-Z]{2,5}-?[A-Z]?\s*\d{3,8}\b/);
      if (tokenMatch) {
        regValue = cleanText(tokenMatch[0]);
        break;
      }
    }
  }

  if (regValue) out.result_registration_number = regValue;

  const typeMatch = text.match(/Type\s*([A-Za-z\s]+)$/i);
  if (typeMatch) out.result_type = cleanText(typeMatch[1]);

  return out;
}

function parseDetailText(bodyText) {
  const text = cleanText(bodyText);
  const out = {};

  const nameMatch = text.match(/(J\.\s*HUTCHINSON\s*PTY\.\s*LTD\.)/i);
  if (nameMatch) out.practitioner_name = cleanText(nameMatch[1]);

  const addressMatch = text.match(/Business address\s+(.+?)\s+Contact Details/i);
  if (addressMatch) out.business_address = cleanText(addressMatch[1]);

  const contactMatch = text.match(/Contact Details\s+([0-9\s\+\-\(\)]+)\s+(Commercial Builder|Domestic Builder)/i);
  if (contactMatch) out.contact_number = cleanText(contactMatch[1]);

  const registrationPattern = /(Commercial Builder - Unlimited|Domestic Builder - Unlimited)\s+Limitations\s+Conditions\s+Status\s+(Current|In-Effect|Inactive|Cancelled|Suspended)\s+Registration number\s+([A-Z]{2,5}-?[A-Z]?\s*\d{3,8})\s+Commenced\s+(\d{2}\/\d{2}\/\d{4})\s+Anniversary\s+(\d{2}\/\d{2}\/\d{4})\s+Expires\s+(\d{2}\/\d{2}\/\d{4})/gi;
  const registrations = [];
  let m;
  while ((m = registrationPattern.exec(text)) !== null) {
    registrations.push({
      class: cleanText(m[1]),
      status: cleanText(m[2]),
      registration_number: cleanText(m[3]),
      commenced: cleanText(m[4]),
      anniversary: cleanText(m[5]),
      expires: cleanText(m[6])
    });
  }
  if (registrations.length > 0) out.registrations = registrations;

  return out;
}

async function extractDetailPage(context, detailUrl) {
  const page = await context.newPage();
  await page.goto(detailUrl, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);

  const pageTitle = cleanText(await page.title());
  const heading = cleanText((await page.locator("h1, h2").first().textContent().catch(() => "")) || "");
  const bodyText = cleanText(await page.locator("body").innerText());

  const fields = parseDetailText(bodyText);

  await page.close();

  return {
    detail_url: detailUrl,
    page_title: pageTitle,
    heading,
    extracted_fields: fields,
    additional_text: bodyText.slice(0, 1200)
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const browser = await chromium.launch({ headless: !args.debug });
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    await page.goto(TARGET_URL, { waitUntil: "domcontentloaded" });
    await page.locator('input[name="practitionerName"]').fill(args.practitionerName);
    await page.getByRole("button", { name: "Search" }).click();
    await page.waitForTimeout(2500);

    const resultSummary = cleanText(
      (await page.locator("text=/Found\\s+\\d+\\s+practitioners/i").first().textContent().catch(() => "")) || ""
    );

    const detailLinks = await page.locator("a.search-result-name-text-style").evaluateAll((anchors) => {
      return anchors.map((a) => ({
        name: (a.textContent || "").replace(/\s+/g, " ").trim(),
        href: a.href,
        card_text: (a.closest("div")?.parentElement?.innerText || a.textContent || "").trim()
      }));
    });

    const uniqueDetailLinks = [];
    const seen = new Set();
    for (const item of detailLinks) {
      if (!item.href || seen.has(item.href)) continue;
      seen.add(item.href);
      uniqueDetailLinks.push(item);
    }

    if (uniqueDetailLinks.length !== 2) {
      throw new Error(
        `Expected 2 result detail URLs but found ${uniqueDetailLinks.length}.`
      );
    }

    const resultPayload = [];
    for (const item of uniqueDetailLinks) {
      const detailData = await extractDetailPage(context, item.href);
      resultPayload.push({
        result_card: parseResultCard(item.card_text),
        ...detailData
      });
    }

    const output = {
      scraped_at: formatLocalIso(),
      source: TARGET_URL,
      query: {
        practitioner_name: args.practitionerName
      },
      search_summary: resultSummary,
      results_count: resultPayload.length,
      results: resultPayload,
      notes: [
        "Relevant details are interpreted as visible licence-holder fields in result cards and practitioner detail pages.",
        "Result links are read from anchor elements rendered in the BAMS search results list."
      ]
    };

    await fs.writeFile(args.outputFile, `${JSON.stringify(output, null, 2)}\n`, "utf-8");
    console.log(`Wrote ${output.results_count} records to ${args.outputFile}`);
  } finally {
    await context.close();
    await browser.close();
  }
}

main().catch((err) => {
  console.error("Scrape failed:", err.message);
  process.exitCode = 1;
});
