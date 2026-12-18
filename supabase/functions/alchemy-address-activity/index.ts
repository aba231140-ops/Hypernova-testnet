
import { createClient } from "jsr:@supabase/supabase-js@2";

const NETWORKS = [
  {
    chainId: 998,
    name: "HyperEVM Testnet",
    webhook: "ALCHEMY_WEBHOOK_ID_HYPEREVM_TESTNET",
    signing: "ALCHEMY_WEBHOOK_SIGNING_KEY_HYPEREVM_TESTNET",
    rpc: "ALCHEMY_HYPERLIQUID_TESTNET_RPC_URL",
    symbol: "HYPE",
  },
  {
    chainId: 11155111,
    name: "Ethereum Sepolia",
    webhook: "ALCHEMY_WEBHOOK_ID_ETH_SEPOLIA",
    signing: "ALCHEMY_WEBHOOK_SIGNING_KEY",
    rpc: "ALCHEMY_ETH_SEPOLIA_RPC_URL",
    symbol: "ETH",
  },
  {
    chainId: 97,
    name: "BNB Testnet",
    webhook: "ALCHEMY_WEBHOOK_ID_BNB_TESTNET",
    signing: "ALCHEMY_WEBHOOK_SIGNING_KEY_BNB_TESTNET",
    rpc: "ALCHEMY_BNB_TESTNET_RPC_URL",
    symbol: "tBNB",
  },
  {
    chainId: 80002,
    name: "Polygon Amoy",
    webhook: "ALCHEMY_WEBHOOK_ID_POLYGON_AMOY",
    signing: "ALCHEMY_WEBHOOK_SIGNING_KEY_POLYGON_AMOY",
    rpc: "ALCHEMY_POLYGON_AMOY_RPC_URL",
    symbol: "POL",
  },
  {
    chainId: 421614,
    name: "Arbitrum Sepolia",
    webhook: "ALCHEMY_WEBHOOK_ID_ARB_SEPOLIA",
    signing: "ALCHEMY_WEBHOOK_SIGNING_KEY_ARB_SEPOLIA",
    rpc: "ALCHEMY_ARB_SEPOLIA_RPC_URL",
    symbol: "ETH",
  },
];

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

  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ received.charCodeAt(i);
  }
  return diff === 0;
}

async function rpc(url: string, method: string, params: unknown[]) {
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

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return json({ error: "Méthode non autorisée." }, 405);
  }

  try {
    const rawBody = await request.text();
    const payload = JSON.parse(rawBody);

    if (payload.type !== "ADDRESS_ACTIVITY") {
      return json({ received: true, ignored: "Type non pris en charge." });
    }

    const network = NETWORKS.find(
      (item) =>
        Deno.env.get(item.webhook) &&
        Deno.env.get(item.webhook) === payload.webhookId,
    );

    if (!network) {
      return json({
        error: "Webhook inconnu ou réseau non configuré.",
      }, 400);
    }

    const signingKey = Deno.env.get(network.signing);
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const rpcUrl = Deno.env.get(network.rpc);

    if (!signingKey || !supabaseUrl || !serviceRoleKey || !rpcUrl) {
      throw new Error(`Configuration incomplète : ${network.name}`);
    }

    const signature = request.headers.get("x-alchemy-signature") || "";
    const valid = await verifySignature(rawBody, signature, signingKey);

    if (!valid) {
      return json({ error: "Signature Alchemy invalide." }, 401);
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const activities = payload.event?.activity || [];
    let saved = 0;
    let ignored = 0;

    for (const activity of activities) {
      if (activity.removed === true) {
        ignored++;
        continue;
      }

      const category = String(activity.category || "").toLowerCase();
      const isNative = category === "external";
      const isToken =
        (category === "erc20" || category === "token") &&
        activity.rawContract?.decimals !== undefined;

      if (!isNative && !isToken) {
        ignored++;
        continue;
      }

      const toAddress = String(activity.toAddress || "").toLowerCase();
      const txHash = String(activity.hash || "");

      if (!/^0x[a-f0-9]{40}$/.test(toAddress) ||
          !/^0x[a-f0-9]{64}$/i.test(txHash)) {
        ignored++;
        continue;
      }

      const { data: wallets, error: walletError } = await supabase
        .from("wallets")
        .select("user_id,address")
        .eq("chain_id", network.chainId)
        .ilike("address", toAddress)
        .limit(1);

      if (walletError) throw walletError;

      if (!wallets?.length) {
        ignored++;
        continue;
      }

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
        receipt.blockNumber,
        16,
      );

      const latestHex = await rpc(rpcUrl, "eth_blockNumber", []);
      const latestBlock = Number.parseInt(latestHex, 16);
      const confirmations = Math.max(
        0,
        latestBlock - blockNumber + 1,
      );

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
        if (
          String(transaction.to || "").toLowerCase() !== toAddress
        ) {
          ignored++;
          continue;
        }

        amountRaw = BigInt(transaction.value || "0x0").toString();
        decimals = 18;
        symbol = network.symbol;
        tokenAddress = null;
        eventIndex = -1;
      } else {
        const rawValue = activity.rawContract?.rawValue;
        if (!rawValue) {
          ignored++;
          continue;
        }

        amountRaw = BigInt(rawValue).toString();
        decimals = Number(activity.rawContract.decimals);
        symbol = String(activity.asset || "TOKEN");
        tokenAddress = String(
          activity.rawContract.address || "",
        ).toLowerCase() || null;

        eventIndex = Number.parseInt(
          activity.log?.logIndex || "0x0",
          16,
        );
      }

      const status = confirmations >= 12 ? "confirmed" : "pending";

      const { error: saveError } = await supabase
        .from("wallet_deposits")
        .upsert({
          user_id: wallets[0].user_id,
          wallet_address: wallets[0].address,
          chain_id: network.chainId,
          transaction_hash: txHash,
          event_index: eventIndex,
          block_number: blockNumber,
          block_hash: receipt.blockHash,
          from_address: String(
            activity.fromAddress || transaction.from || "",
          ).toLowerCase(),
          to_address: toAddress,
          asset_type: isNative ? "native" : "erc20",
          token_address: tokenAddress,
          token_symbol: symbol,
          amount_raw: amountRaw,
          token_decimals: decimals,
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
      chain_id: network.chainId,
      network: network.name,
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
