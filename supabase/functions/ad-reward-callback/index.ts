
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const EXPECTED_AD_UNIT =
  "ca-app-pub-2132273509589880/8792510534";

const EXPECTED_REWARD_AMOUNT = "5";
const EXPECTED_REWARD_ITEM = "Points de fidélité";

const GOOGLE_KEYS_URL =
  "https://www.gstatic.com/admob/reward/verifier-keys.json";

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);

  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function derToRaw(signature: Uint8Array): Uint8Array {
  let offset = 0;

  if (signature[offset++] !== 0x30) {
    throw new Error("Invalid signature format");
  }

  let sequenceLength = signature[offset++];

  if (sequenceLength & 0x80) {
    const count = sequenceLength & 0x7f;
    sequenceLength = 0;

    for (let i = 0; i < count; i++) {
      sequenceLength = (sequenceLength << 8) | signature[offset++];
    }
  }

  if (signature[offset++] !== 0x02) {
    throw new Error("Invalid signature R");
  }

  const rLength = signature[offset++];
  let r = signature.slice(offset, offset + rLength);
  offset += rLength;

  if (signature[offset++] !== 0x02) {
    throw new Error("Invalid signature S");
  }

  const sLength = signature[offset++];
  let s = signature.slice(offset, offset + sLength);

  while (r.length > 32 && r[0] === 0) {
    r = r.slice(1);
  }

  while (s.length > 32 && s[0] === 0) {
    s = s.slice(1);
  }

  if (r.length > 32 || s.length > 32) {
    throw new Error("Invalid ECDSA values");
  }

  const raw = new Uint8Array(64);
  raw.set(r, 32 - r.length);
  raw.set(s, 64 - s.length);

  return raw;
}

async function verifyAdMobSignature(
  url: URL,
): Promise<boolean> {
  const rawQuery = url.search.slice(1);
  const parts = rawQuery.split("&");

  const signatureIndex = parts.findIndex((part) =>
    part.startsWith("signature=")
  );

  const keyIdIndex = parts.findIndex((part) =>
    part.startsWith("key_id=")
  );

  // Google places signature and key_id at the end.
  if (
    signatureIndex < 0 ||
    keyIdIndex !== signatureIndex + 1 ||
    keyIdIndex !== parts.length - 1
  ) {
    return false;
  }

  const signedContent = parts
    .slice(0, signatureIndex)
    .join("&");

  if (!signedContent) return false;

  const params = new URLSearchParams(rawQuery);
  const signatureText = params.get("signature");
  const keyIdText = params.get("key_id");

  if (!signatureText || !keyIdText) return false;

  const keyId = Number(keyIdText);

  if (!Number.isSafeInteger(keyId)) return false;

  const keysResponse = await fetch(GOOGLE_KEYS_URL, {
    headers: { "Cache-Control": "no-cache" },
  });

  if (!keysResponse.ok) {
    throw new Error("Unable to retrieve Google public keys");
  }

  const keyData = await keysResponse.json();

  const selectedKey = keyData.keys?.find(
    (key: { keyId: number; base64: string }) =>
      key.keyId === keyId
  );

  if (!selectedKey?.base64) return false;

  const publicKey = await crypto.subtle.importKey(
    "spki",
    base64ToBytes(selectedKey.base64),
    {
      name: "ECDSA",
      namedCurve: "P-256",
    },
    false,
    ["verify"],
  );

  const signatureDer = base64UrlToBytes(signatureText);
  const signatureRaw = derToRaw(signatureDer);

  return await crypto.subtle.verify(
    {
      name: "ECDSA",
      hash: "SHA-256",
    },
    publicKey,
    signatureRaw,
    new TextEncoder().encode(signedContent),
  );
}

Deno.serve(async (request: Request) => {
  try {
    if (request.method !== "GET") {
      return new Response("Method not allowed", {
        status: 405,
      });
    }

    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
      throw new Error("Missing Supabase server configuration");
    }

    const url = new URL(request.url);
    const params = url.searchParams;

    // Verify Google's cryptographic signature first.
    const signatureValid = await verifyAdMobSignature(url);

    if (!signatureValid) {
      return new Response("Invalid signature", {
        status: 401,
      });
    }

    const userId = params.get("user_id");
    const transactionId = params.get("transaction_id");
    const adUnitId = params.get("ad_unit");
    const rewardAmount = params.get("reward_amount");
    const rewardItem = params.get("reward_item");

    if (
      !userId ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId) ||
      !transactionId ||
      !adUnitId ||
      rewardAmount !== EXPECTED_REWARD_AMOUNT ||
      rewardItem !== EXPECTED_REWARD_ITEM ||
      adUnitId !== EXPECTED_AD_UNIT
    ) {
      return new Response("Invalid reward parameters", {
        status: 400,
      });
    }

    // Ask Supabase to award the reward exactly once.
    const rewardResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/grant_ad_loyalty_reward`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": SERVICE_ROLE_KEY,
          "Authorization": `Bearer ${SERVICE_ROLE_KEY}`,
        },
        body: JSON.stringify({
          p_user_id: userId,
          p_transaction_id: transactionId,
          p_ad_unit_id: adUnitId,
        }),
      },
    );

    if (!rewardResponse.ok) {
      throw new Error("Supabase reward operation failed");
    }

    const result = await rewardResponse.json();

    // Duplicate callbacks and daily-limit callbacks are safely
    // acknowledged without awarding additional points.
    return new Response(
      JSON.stringify(result),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
        },
      },
    );
  } catch (_error) {
    // Do not expose internal keys or server details.
    return new Response("Internal server error", {
      status: 500,
    });
  }
});
