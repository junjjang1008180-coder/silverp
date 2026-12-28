import { coach } from "../../server/coach";
import { readFileSync } from "node:fs";
import { getCACertificates, setDefaultCACertificates } from "node:tls";
// The preview can resume with a newer system CA bundle than the running Node process.
if (process.env.NODE_ENV === "development" && process.env.NODE_EXTRA_CA_CERTS) {
  const chain =
    readFileSync(process.env.NODE_EXTRA_CA_CERTS, "utf8").match(
      /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,
    ) ?? [];
  setDefaultCACertificates([
    ...new Set([...getCACertificates("default"), ...chain]),
  ]);
}
export function POST(request: Request) {
  return coach(request, {
    BAZE_API_BASE: process.env.BAZE_API_BASE,
    BAZE_API_KEY: process.env.BAZE_API_KEY,
  });
}
