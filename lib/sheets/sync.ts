/**
 * Append unsynced OrderRecord rows to a Google Sheet.
 *
 * Authentication uses a Google service account JSON, base64-encoded
 * in env GOOGLE_SERVICE_ACCOUNT_B64. The spreadsheet must be shared
 * with the service account email (Editor).
 *
 * Implementation builds a JWT and exchanges it for an access token
 * directly, to avoid pulling googleapis (large dep) into the bundle.
 */
import crypto from "node:crypto";
import prisma from "../../app/db.server";

const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";

type ServiceAccount = {
  client_email: string;
  private_key: string;
};

function loadServiceAccount(): ServiceAccount | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_B64;
  if (!raw) return null;
  try {
    const decoded = Buffer.from(raw, "base64").toString("utf8");
    return JSON.parse(decoded);
  } catch {
    return null;
  }
}

async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const claim = {
    iss: sa.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    exp: now + 3600,
    iat: now,
  };
  const enc = (o: object) =>
    Buffer.from(JSON.stringify(o)).toString("base64url");

  const unsigned = `${enc(header)}.${enc(claim)}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  const signature = signer.sign(sa.private_key).toString("base64url");
  const jwt = `${unsigned}.${signature}`;

  const resp = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!resp.ok) throw new Error(`Sheets auth failed: ${resp.status} ${await resp.text()}`);
  const data = (await resp.json()) as { access_token: string };
  return data.access_token;
}

export async function syncPendingOrdersToSheet(
  shop: string,
): Promise<{ synced: number }> {
  const settings = await prisma.shopSettings.findUnique({ where: { shop } });
  if (!settings?.sheetsSpreadsheetId) return { synced: 0 };

  const sa = loadServiceAccount();
  if (!sa) throw new Error("GOOGLE_SERVICE_ACCOUNT_B64 not configured");

  const orders = await prisma.orderRecord.findMany({
    where: { shop, syncedToSheets: false },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
  if (!orders.length) return { synced: 0 };

  const token = await getAccessToken(sa);

  const values = orders.map((o) => [
    o.createdAt.toISOString(),
    o.shopifyOrderName ?? "",
    o.customerName,
    o.phone,
    o.email ?? "",
    o.address1,
    o.city ?? "",
    o.country ?? "",
    (o.totalCents / 100).toFixed(2),
    o.currency,
    o.status,
  ]);

  const range = `${settings.sheetsTabName}!A:K`;
  const url =
    `${SHEETS_API}/${settings.sheetsSpreadsheetId}/values/${encodeURIComponent(range)}` +
    `:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;

  const resp = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ values }),
  });
  if (!resp.ok) throw new Error(`Sheets append failed: ${resp.status} ${await resp.text()}`);

  await prisma.orderRecord.updateMany({
    where: { id: { in: orders.map((o) => o.id) } },
    data: { syncedToSheets: true },
  });

  return { synced: orders.length };
}
