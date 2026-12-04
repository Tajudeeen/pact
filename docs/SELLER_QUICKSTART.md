# Seller quickstart

Pact Access's first-release design protects one canonical resource on Concordium testnet. Pact is intended to be the resource origin and payment gateway. The facilitator is not yet deployed, and the complete payment-to-delivery path has not been demonstrated. The Hono code below is a reference integration pattern, not a verified live seller installation.

## 1. Configure the protected resource

Deploy the facilitator Worker and configure its testnet values first. Keep the resource-admin key in a server-side secret store.

Upload a resource with:

- PUT https://pact-access.vercel.app/api/access/resources
- Authorization: Bearer <PACT_RESOURCE_ADMIN_KEY>
- JSON body containing the canonical resourceId, contentType, and resource content

The configured resource ID is:

~~~text
https://pact-access.vercel.app/api/access/resource
~~~

The first release accepts application/json, text/csv, or text/plain, up to 256 KiB. The upload response includes a SHA-256 digest. Pact checks that digest before releasing the resource.

See [docs/PC_CHECKLIST.md](PC_CHECKLIST.md) for the complete PowerShell upload example and required Worker configuration.

## 2. Proxy the seller route through Pact

Example using Hono:

~~~ts
const PACT_RESOURCE_URL =
  "https://pact-access.vercel.app/api/access/resource";

app.get("/reports/premium", async (c) => {
  const headers = new Headers();

  for (const name of ["X-PACT-ACCESS-REQUEST", "PAYMENT-SIGNATURE"]) {
    const value = c.req.header(name);
    if (value) headers.set(name, value);
  }

  const upstream = await fetch(PACT_RESOURCE_URL, {
    method: "GET",
    headers,
    redirect: "manual",
  });

  return new Response(upstream.body, {
    status: upstream.status,
    headers: upstream.headers,
  });
});
~~~

This proxy deliberately forwards only the verified Pact request ID and x402 payment signature. Keep seller, resource, price, recipient, network, and sponsor configuration on the server. Never accept those values as authority from query parameters or a buyer-supplied JSON body.

Preserve the upstream response status and headers. A 402 response carries the x402 payment requirements. A pending response tells the buyer to retry the same request ID without submitting a second payment. A successful response contains the protected bytes and a payment receipt.

## 3. Keep the resource protected

Do not serve another copy of the protected bytes from an unguarded route. Do not log the PAYMENT-SIGNATURE header, owner signature, wallet private key, or resource-admin key. Treat a 202 PAYMENT_PENDING response as an unresolved settlement, not a successful payment.

## Release boundary

The route above is the seller-side proxy pattern for the current one-resource release. Multi-tenant seller accounts, per-seller resource configuration, and an independently deployable middleware package are not yet part of the shipped release. The facilitator deployment and a complete real testnet payment flow also remain outstanding. See [the evidence register](../evidence/README.md) before describing the integration as live end to end.
