# Three-Way Match Engine

A backend service that performs **three-way matching** between Purchase Orders (PO), Goods Receipt Notes (GRN), and Invoices using AI-powered document parsing.

---

## Stack

- **Node.js + Express** — HTTP server and routing
- **MongoDB + Mongoose** — Document storage
- **Gemini API (gemini-1.5-flash)** — PDF parsing to structured JSON
- **Multer** — PDF file upload handling

---

## Quick Start

### Prerequisites

- Node.js 18+
- MongoDB running locally (or a MongoDB Atlas URI)
- A [Gemini API key](https://aistudio.google.com/app/apikey)

### Setup

```bash
git clone <your-repo-url>
cd three-way-match-engine
npm install

cp .env.example .env
# Edit .env and fill in your GEMINI_API_KEY and MONGODB_URI

npm start
# or: npm run dev  (with nodemon auto-reload)
```

Server starts at `http://localhost:3000`.

---

## API Reference

### 1. Upload Document
```
POST /documents/upload
Content-Type: multipart/form-data

Fields:
  file         — PDF file
  documentType — "po" | "grn" | "invoice"
```

**Response:**
```json
{
  "message": "PO uploaded and parsed successfully",
  "documentId": "...",
  "documentType": "po",
  "poNumber": "CI4PO05788",
  "parsedData": { ... },
  "matchStatus": "insufficient_documents"
}
```

### 2. Get Document by ID
```
GET /documents/:id
GET /documents/:id?type=po|grn|invoice   (optional hint to skip searching all collections)
```

### 3. List Documents
```
GET /documents
GET /documents?type=po|grn|invoice
GET /documents?poNumber=CI4PO05788
```

### 4. Get Three-Way Match Result
```
GET /match/:poNumber
```

**Response:**
```json
{
  "poNumber": "CI4PO05788",
  "status": "partially_matched",
  "reasons": ["invoice_qty_exceeds_grn_qty"],
  "lastUpdated": "...",
  "documents": {
    "po": { ... },
    "grns": [ ... ],
    "invoices": [ ... ]
  },
  "itemDetails": [
    {
      "itemCode": "11423",
      "description": "Cheesy Spicy Veg Momos 24.0 Pieces",
      "poQuantity": 50,
      "totalGrnQuantity": 50,
      "totalInvoiceQuantity": 50,
      "status": "matched",
      "reasons": []
    }
  ]
}
```

### 5. Rerun Match (debugging)
```
POST /match/:poNumber/rerun
```

---

## Match Statuses

| Status | Meaning |
|---|---|
| `matched` | All items match across PO, GRN(s), and Invoice(s) |
| `partially_matched` | Some items match, some have issues |
| `mismatch` | Validation failures found |
| `insufficient_documents` | PO, at least one GRN, or at least one Invoice missing |

### Mismatch Reasons

| Reason | Description |
|---|---|
| `grn_qty_exceeds_po_qty` | GRN received more than PO ordered |
| `invoice_qty_exceeds_po_qty` | Invoice billed more than PO ordered |
| `invoice_qty_exceeds_grn_qty` | Invoice billed more than was received |
| `invoice_date_after_po_date` | Invoice date is later than PO date |
| `item_missing_in_po` | GRN/Invoice references an item not in the PO |
| `duplicate_po` | A PO with the same number already exists |
| `no_grn_uploaded` | No GRN found for this PO |
| `no_invoice_uploaded` | No Invoice found for this PO |

---

## Data Model

### PO
```
poNumber (unique), poDate, vendorName, vendorGstin, buyerName, buyerGstin,
paymentTerms, poReleaseDate, expectedDeliveryDate, poExpiryDate,
items[]: { itemCode, description, quantity, unitPrice, taxableValue, hsnCode, mrp },
totalAmount, totalTax, grandTotal
```

### GRN
```
grnNumber (unique), poNumber (FK), grnDate, inboundNumber, invoiceNumber,
items[]: { itemCode, description, expectedQuantity, receivedQuantity, unitPrice, taxableValue, hsnCode, lotNumber },
totalExpected, totalReceived, totalAmount
```

### Invoice
```
invoiceNumber (unique), poNumber (FK), invoiceDate, vendorName, vendorGstin,
buyerName, buyerGstin, irnNumber, deliveryChallanNumber,
items[]: { itemCode, description, quantity, unitPrice, taxableValue, hsnCode, cgstRate, sgstRate },
totalAmount, totalTax, grandTotal
```

### MatchResult
```
poNumber (unique), status, reasons[], itemDetails[], poId, grnIds[], invoiceIds[], lastUpdated
```

---

## Item Matching Key Choice

Items are matched using **`itemCode`** (the SKU/item code field) as the primary key.

**Reasoning:**
- All three document types (PO, GRN, Invoice) carry an item code column that corresponds to the vendor's product catalog.
- Item descriptions can vary slightly in wording between documents (e.g. "Meatigo Hot Wings 250g" vs "Meatigo RTC Meatigo Hot Wings 250g"), making description-based matching fragile.
- The item code is a stable, concise identifier that survives copy/paste errors and description truncation.
- The GRN in this dataset uses the exact same SKU codes as the PO, confirming this is the intended join key.

**Fallback:** For PO items with no explicit item code in the source document, the row number (S.No) is used as a string fallback to ensure all items are captured.

---

## Parsing Flow

```
Upload PDF
    │
    ▼
Multer saves file to /uploads/
    │
    ▼
Gemini 1.5 Flash parses PDF as base64
    │
    ▼
Prompt returns structured JSON
(json code fences stripped if present)
    │
    ▼
Validated and saved to MongoDB
(duplicate check on poNumber / grnNumber / invoiceNumber)
    │
    ▼
performMatch(poNumber) triggered
    │
    ▼
MatchResult upserted in MongoDB
    │
    ▼
Upload file deleted from disk
```

---

## Out-of-Order Upload Handling

Documents are stored independently in separate MongoDB collections (PO, GRN, Invoice), all linked by `poNumber`.

**`performMatch(poNumber)`** is called after every upload. It:
1. Fetches whatever documents are currently available for that `poNumber`.
2. Returns `insufficient_documents` if PO, GRN, or Invoice are missing.
3. Once all three are present, runs full item-level validation.
4. Upserts the result — so it's always the latest state.

This means: upload Invoice first → match = `insufficient_documents`. Upload PO → still `insufficient_documents`. Upload GRN → full match runs automatically.

---

## Assumptions

1. **One PO per `poNumber`** — duplicate PO uploads are rejected with HTTP 409.
2. **Multiple GRNs and Invoices** are supported and their quantities are aggregated per item before matching.
3. **Invoice date ≤ PO date** is a hard rule per the assignment spec (note: in the sample data, both are 2026-03-24 for invoice vs 2026-03-17 for PO, which would flag `invoice_date_after_po_date`).
4. Gemini may not perfectly extract all items from a very dense PDF in one pass — the prompt is tuned to extract all line items, but real-world PDFs may need retry logic.
5. PDFs are deleted from disk after processing. Only the parsed JSON is stored in MongoDB.

---

## Tradeoffs

| Decision | Tradeoff |
|---|---|
| Gemini 1.5 Flash for parsing | Fast and cheap, but less accurate than Pro on complex tables — could switch to gemini-1.5-pro for better accuracy |
| Synchronous match on upload | Simpler to reason about; for high volume a queue (BullMQ/Redis) would be better |
| itemCode as match key | Works perfectly when item codes are consistent; falls back to row index if missing |
| In-process file handling | Simple; a production system would use S3 or GCS for file storage |
| MatchResult upsert | Always fresh; no history of match state changes — could add versioning |

---

## What I'd Improve With More Time

- **Retry logic** for Gemini parsing failures
- **Queue-based matching** (BullMQ) to handle high-volume uploads without blocking the HTTP response
- **Swagger/OpenAPI** docs auto-generated from route definitions
- **Unit tests** for `matchService.js` covering all mismatch edge cases
- **Partial GRN tracking** — flag items where GRN quantity < PO quantity (goods not yet fully received)
- **Authentication** — API key or JWT middleware
- **S3 file storage** instead of local disk for uploaded PDFs (before Gemini parsing)
- **Admin dashboard** frontend to visualize match results

---

## Postman Collection

Import `postman/Three-Way-Match.postman_collection.json` into Postman.

Set the `baseUrl` variable to `http://localhost:3000` and start uploading.
