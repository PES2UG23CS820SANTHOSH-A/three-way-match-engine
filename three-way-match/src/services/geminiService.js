const { GoogleGenerativeAI } = require("@google/generative-ai");
const fs = require("fs");

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const PO_PROMPT = `
Extract the following structured JSON from this Purchase Order PDF. Return ONLY valid JSON, no markdown, no explanation.

{
  "poNumber": "string",
  "poDate": "YYYY-MM-DD",
  "poReleaseDate": "YYYY-MM-DD or null",
  "expectedDeliveryDate": "YYYY-MM-DD or null",
  "poExpiryDate": "YYYY-MM-DD or null",
  "vendorName": "string",
  "vendorAddress": "string",
  "vendorGstin": "string or null",
  "buyerName": "string",
  "buyerGstin": "string or null",
  "paymentTerms": "string or null",
  "items": [
    {
      "itemCode": "string (use the item code/SKU from the table, if missing use row number as string)",
      "description": "string",
      "quantity": number,
      "unitPrice": number,
      "taxableValue": number,
      "hsnCode": "string or null",
      "mrp": number or null
    }
  ],
  "totalAmount": number,
  "totalTax": number,
  "grandTotal": number
}

Important:
- poNumber is the PO No field (e.g. CI4PO05788)
- Extract ALL line items from the table
- itemCode: use the Item Code column if present; if blank/missing, use the row S.No as a string fallback
- dates must be in YYYY-MM-DD format
`;

const GRN_PROMPT = `
Extract the following structured JSON from this Goods Receipt Note (GRN) PDF. Return ONLY valid JSON, no markdown, no explanation.

{
  "grnNumber": "string",
  "poNumber": "string",
  "grnDate": "YYYY-MM-DD",
  "createDate": "YYYY-MM-DD or null",
  "inboundNumber": "string or null",
  "invoiceNumber": "string or null",
  "invoiceDate": "YYYY-MM-DD or null",
  "vendorName": "string",
  "items": [
    {
      "itemCode": "string (SKU Code column)",
      "description": "string",
      "expectedQuantity": number,
      "receivedQuantity": number,
      "unitPrice": number,
      "taxableValue": number,
      "hsnCode": "string or null",
      "lotNumber": "string or null",
      "mrp": number or null
    }
  ],
  "totalExpected": number,
  "totalReceived": number,
  "totalAmount": number
}

Important:
- grnNumber is the GRN No field
- poNumber is the PO No field
- itemCode: use the SKU Code column
- receivedQuantity: use the Recv Qty column
- expectedQuantity: use the Exp Qty column
- Extract ALL line items
`;

const INVOICE_PROMPT = `
Extract the following structured JSON from this Tax Invoice PDF. Return ONLY valid JSON, no markdown, no explanation.

{
  "invoiceNumber": "string",
  "poNumber": "string",
  "invoiceDate": "YYYY-MM-DD",
  "vendorName": "string",
  "vendorGstin": "string or null",
  "buyerName": "string",
  "buyerGstin": "string or null",
  "irnNumber": "string or null",
  "deliveryChallanNumber": "string or null",
  "items": [
    {
      "itemCode": "string (Item Code column)",
      "description": "string",
      "quantity": number,
      "unitPrice": number,
      "taxableValue": number,
      "hsnCode": "string or null",
      "cgstRate": number,
      "sgstRate": number,
      "totalAmount": number
    }
  ],
  "totalAmount": number,
  "totalTax": number,
  "grandTotal": number
}

Important:
- invoiceNumber is the Invoice No field
- poNumber is the Customer Order No field (e.g. CI4PO05788)
- itemCode: use the Item Code column
- Extract ALL line items from both pages
`;

async function parseDocument(filePath, documentType) {
  const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

  const fileData = fs.readFileSync(filePath);
  const base64Data = fileData.toString("base64");

  const promptMap = {
    po: PO_PROMPT,
    grn: GRN_PROMPT,
    invoice: INVOICE_PROMPT,
  };

  const prompt = promptMap[documentType];
  if (!prompt) throw new Error(`Unknown document type: ${documentType}`);

  const result = await model.generateContent([
    {
      inlineData: {
        mimeType: "application/pdf",
        data: base64Data,
      },
    },
    prompt,
  ]);

  const text = result.response.text().trim();

  // Strip markdown code fences if present
  const cleaned = text.replace(/```json\s*/gi, "").replace(/```\s*/gi, "").trim();

  try {
    return JSON.parse(cleaned);
  } catch (e) {
    console.error("Failed to parse Gemini response:", cleaned);
    throw new Error("Gemini returned invalid JSON: " + e.message);
  }
}

module.exports = { parseDocument };
