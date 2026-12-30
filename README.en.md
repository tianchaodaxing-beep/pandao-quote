# Quote generator

**v1.1.0** Use quote templates, discount and tax shortcuts, and preview the printable document.

[Simplified Chinese](README.md) · English

Edit quote items, discounts and tax, then print or export a quote.

Runs locally in your browser. No account or paid API is required. Demo data is fictional.

[Open online](https://tianchaodaxing-beep.github.io/pandao-quote/?lang=en) · [Download](https://github.com/tianchaodaxing-beep/pandao-quote/releases/latest) · [All projects](https://github.com/tianchaodaxing-beep/pandao-open-tools)

## Getting started

Download and extract the ZIP, then open `index.html`. On Windows you can double-click `Start-tool.cmd`. Keep the entire extracted folder together. Click **English** in the header; use the same button to return to Chinese. Language selection preserves current inputs. Use `?lang=en` for a direct English page.

1. Enter supplier, customer, quote number, currency and validity period.
2. Edit items, quantities and unit prices, then generate the quote.
3. Print to PDF or export a spreadsheet.

## Files and data

Spreadsheet import supports `.xlsx`, `.xls`, `.csv` and `.tsv`. Only the first worksheet is read. A spreadsheet is limited to 20,000 rows and 10 MB. Text-file support varies by tool.

Spreadsheet templates and export headers follow the selected language. Chinese and English template headers can both be imported. User-entered content and numeric results are retained as entered. Data is processed on your device and is not uploaded by the tool. Export any data you need before closing: inputs are not saved automatically.

## Supported scope

Tax is added to the discounted amount. The quote is not a tax invoice. Currency is a unit label and does not convert amounts.

## Development and licensing

Run `npm test` with Node.js 20 or later. Using the page requires no Node.js installation or runtime dependency.

Version 1.0.5 fixes year-end date handling.

Starting with version 1.0.5, the tool is free for personal and non-commercial use. Commercial use requires a separate written license. Contact [tianchaodaxing@gmail.com](mailto:tianchaodaxing@gmail.com).

Version 1.0.4 and earlier releases retain their original MIT license.

See the [license](LICENSE). SheetJS Community Edition 0.20.3 uses Apache-2.0. See [third-party notices](THIRD_PARTY_NOTICES.md).

## Feedback

Use the [issue tracker](https://github.com/tianchaodaxing-beep/pandao-quote/issues) to describe your use case and expected result. Use fictional examples in public reports; do not post customer data or credentials.

## Contact

Project enquiries and collaboration: [tianchaodaxing@gmail.com](mailto:tianchaodaxing@gmail.com)

