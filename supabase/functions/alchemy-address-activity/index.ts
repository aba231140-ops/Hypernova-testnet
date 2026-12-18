
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-alchemy-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function verifySignature(
  body: string,
  signature: string,
  signingKey: string,
): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(signingKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(body),
  );

  const expected = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  const received = signature.toLowerCase().trim();

  if (expected.length !== received.length) return false;

  let difference = 0;
  for (let i = 0; i < expected.length; i++) {
    difference |= expected.charCodeAt(i) ^ received.charCodeAt(i);
  }

  return difference === 0;
}

async function rpc(
  url: string,
  method: string,
  params: unknown[],
) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params,
    }),
  });

  if (!response.ok) {
    throw new Error(`Alchemy RPC HTTP ${response.status}`);
  }

  const result = await response.json();

  if (result.error) {
    throw new Error(result.error.message || "Alchemy RPC error");
  }

  return result.result;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return json({ error: "Méthode non autorisée." }, 405);
  }

  try {
    const signingKey = Deno.env.get("ALCHEMY_WEBHOOK_SIGNING_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const rpcUrl = Deno.env.get("ALCHEMY_ETH_SEPOLIA_RPC_URL");

    if (!signingKey || !supabaseUrl || !serviceRoleKey || !rpcUrl) {
      throw new Error("Configuration serveur incomplète.");
    }

    const rawBody = await request.text();
    const signature = request.headers.get("x-alchemy-signature") || "";

    const valid = await verifySignature(
      rawBody,
      signature,
      signingKey,
    );

    if (!valid) {
      return json({ error: "Signature Alchemy invalide." }, 401);
    }

    const payload = JSON.parse(rawBody);

    if (payload.type !== "ADDRESS_ACTIVITY") {
      return json({ received: true, ignored: "Type non pris en charge." });
    }

    const network = payload.event?.network;

    if (network !== "ETH_SEPOLIA") {
      return json({ received: true, ignored: "Réseau non pris en charge." });
    }

    const activities = payload.event?.activity || [];

    const supabase = createClient(
      supabaseUrl,
      serviceRoleKey,
      { auth: { persistSession: false } },
    );

    let saved = 0;
    let ignored = 0;

    for (const activity of activities) {
      if (activity.removed === true) {
        ignored++;
        continue;
      }

      const category = String(activity.category || "").toLowerCase();

      const isNative = category === "external";
      const isToken = category === "erc20" || category === "token";

      if (!isNative && !isToken) {
        ignored++;
        continue;
      }

      const toAddress = String(activity.toAddress || "").toLowerCase();
      const txHash = String(activity.hash || "");

      if (!toAddress || !txHash) {
        ignored++;
        continue;
      }

      const { data: wallets, error: walletError } = await supabase
        .from("wallets")
        .select("user_id,address")
        .eq("chain_id", 11155111)
        .ilike("address", toAddress)
        .limit(1);

      if (walletError) throw walletError;

      if (!wallets || wallets.length === 0) {
        ignored++;
        continue;
      }

      const wallet = wallets[0];

      const transaction = await rpc(
        rpcUrl,
        "eth_getTransactionByHash",
        [txHash],
      );

      const receipt = await rpc(
        rpcUrl,
        "eth_getTransactionReceipt",
        [txHash],
      );

      if (!transaction || !receipt || receipt.status !== "0x1") {
        ignored++;
        continue;
      }

      const blockNumber = Number.parseInt(
        activity.blockNum || receipt.blockNumber,
        16,
      );

      const latestBlockHex = await rpc(
        rpcUrl,
        "eth_blockNumber",
        [],
      );

      const latestBlock = Number.parseInt(latestBlockHex, 16);
      const confirmations = Math.max(0, latestBlock - blockNumber + 1);

      const block = await rpc(
        rpcUrl,
        "eth_getBlockByNumber",
        [receipt.blockNumber, false],
      );

      const blockTimestamp = block?.timestamp
        ? new Date(
            Number.parseInt(block.timestamp, 16) * 1000,
          ).toISOString()
        : null;

      let amountRaw: string;
      let decimals: number;
      let symbol: string;
      let tokenAddress: string | null;
      let eventIndex: number;

      if (isNative) {
        amountRaw = BigInt(transaction.value || "0x0").toString();
        decimals = 18;
        symbol = "ETH";
        tokenAddress = null;
        eventIndex = -1;
      } else {
        const rawValue = activity.rawContract?.rawValue;

        if (!rawValue) {
          ignored++;
          continue;
        }

        amountRaw = BigInt(rawValue).toString();
        decimals = Number(activity.rawContract?.decimals ?? 18);
        symbol = String(activity.asset || "TOKEN");
        tokenAddress = String(
          activity.rawContract?.address || "",
        ).toLowerCase() || null;

        eventIndex = Number.parseInt(
          activity.log?.logIndex || "0x0",
          16,
        );
      }

      const amount = (
        Number(amountRaw) / Math.pow(10, decimals)
      ).toString();

      const status = confirmations >= 12 ? "confirmed" : "pending";

      const { error: saveError } = await supabase
        .from("wallet_deposits")
        .upsert({
          user_id: wallet.user_id,
          wallet_address: wallet.address,
          chain_id: 11155111,
          transaction_hash: txHash,
          event_index: eventIndex,
          block_number: blockNumber,
          block_hash: receipt.blockHash,
          from_address: String(activity.fromAddress || transaction.from || "").toLowerCase(),
          to_address: toAddress,
          asset_type: isNative ? "native" : "erc20",
          token_address: tokenAddress,
          token_symbol: symbol,
          amount_raw: amountRaw,
          token_decimals: decimals,
          amount,
          confirmations,
          status,
          block_timestamp: blockTimestamp,
        }, {
          onConflict: "chain_id,transaction_hash,event_index",
        });

      if (saveError) throw saveError;

      saved++;
    }

    return json({
      success: true,
      network,
      activities_received: activities.length,
      deposits_saved: saved,
      activities_ignored: ignored,
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : String(error);

    console.error("alchemy-address-activity failed:", message);

    return json({ error: message }, 500);
  }
});
  
