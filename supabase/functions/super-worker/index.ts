
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-hypernova-timestamp, x-hypernova-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};


const NETWORKS: Record<number, { rpc: string; symbol: string }> = {
  998: {
    rpc: Deno.env.get("ALCHEMY_HYPERLIQUID_TESTNET_RPC_URL") ||
      "https://rpc.hyperliquid-testnet.xyz/evm",
    symbol: "HYPE",
  },
  11155111: {
    rpc: Deno.env.get("ALCHEMY_ETH_SEPOLIA_RPC_URL") ||
      "https://rpc.sepolia.ethpandaops.io",
    symbol: "ETH",
  },
  97: {
    rpc: Deno.env.get("ALCHEMY_BNB_TESTNET_RPC_URL") ||
      "https://bsc-prebsc-dataseed.bnbchain.org",
    symbol: "tBNB",
  },
  80002: {
    rpc: Deno.env.get("ALCHEMY_POLYGON_AMOY_RPC_URL") ||
      "https://polygon-amoy.gateway.tenderly.co",
    symbol: "POL",
  },
  421614: {
    rpc: Deno.env.get("ALCHEMY_ARB_SEPOLIA_RPC_URL") ||
      "https://sepolia-rollup.arbitrum.io/rpc",
    symbol: "ETH",
  },
};


const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const BATCH_SIZE = 10;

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
    throw new Error(`RPC HTTP ${response.status}`);
  }

  const data = await response.json();

  if (data.error) {
    throw new Error(data.error.message || "RPC error");
  }

  return data.result;
}

function hexNumber(value: string): number {
  return Number(BigInt(value || "0x0"));
}

function decodeHexString(value: string): string {
  try {
    return new TextDecoder().decode(
      Uint8Array.from(
        (value.slice(2).match(/.{1,2}/g) || []).map((byte: string) =>
          parseInt(byte, 16)
        ),
      ),
    ).replace(/\0/g, "").trim();
  } catch {
    return "";
  }
}

function hexToBytes(value: string): Uint8Array {
  const clean = value.startsWith("0x") ? value.slice(2) : value;

  if (!/^[0-9a-f]+$/i.test(clean) || clean.length % 2 !== 0) {
    throw new Error("Signature invalide.");
  }

  return Uint8Array.from(
    clean.match(/.{2}/g) || [],
    (byte) => parseInt(byte, 16),
  );
}

async function verifyScheduledRequest(req: Request, rawBody: string) {
  const secret = Deno.env.get("HYPERNOVA_CRON_SECRET");
  const timestamp = req.headers.get("x-hypernova-timestamp") || "";
  const signature = req.headers.get("x-hypernova-signature") || "";

  if (!secret || !/^\d+$/.test(timestamp) || !signature) {
    return false;
  }

  const requestTime = Number(timestamp);

  if (
    !Number.isSafeInteger(requestTime) ||
    Math.abs(Math.floor(Date.now() / 1000) - requestTime) > 300
  ) {
    return false;
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );

  return await crypto.subtle.verify(
    "HMAC",
    key,
    hexToBytes(signature),
    new TextEncoder().encode(`${timestamp}.${rawBody}`),
  );
}
function hexToBytes(value: string): Uint8Array {
  const clean = value.startsWith("0x") ? value.slice(2) : value;

  if (!/^[0-9a-f]+$/i.test(clean) || clean.length % 2 !== 0) {
    throw new Error("Signature invalide.");
  }

  return Uint8Array.from(
    clean.match(/.{2}/g) || [],
    (byte) => parseInt(byte, 16),
  );
}

async function verifyScheduledRequest(req: Request, rawBody: string) {
  const secret = Deno.env.get("HYPERNOVA_CRON_SECRET");
  const timestamp = req.headers.get("x-hypernova-timestamp") || "";
  const signature = req.headers.get("x-hypernova-signature") || "";

  if (!secret || !/^\d+$/.test(timestamp) || !signature) {
    return false;
  }

  const requestTime = Number(timestamp);

  if (
    !Number.isSafeInteger(requestTime) ||
    Math.abs(Math.floor(Date.now() / 1000) - requestTime) > 300
  ) {
    return false;
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );

  return await crypto.subtle.verify(
    "HMAC",
    key,
    hexToBytes(signature),
    new TextEncoder().encode(`${timestamp}.${rawBody}`),
  );
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });

  try {
    if (req.method !== "POST") {
      return json({ error: "Méthode non autorisée." }, 405);
    }

    const rawBody = await req.text();

    let body: Record<string, unknown>;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return json({ error: "Corps JSON invalide." }, 400);
    }

    const scheduled = body.mode === "scheduled";

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const admin = createClient(supabaseUrl, serviceKey);

    type Target = {
      user_id: string;
      address: string;
      chain_id: number;
    };

    const targets: Target[] = [];

    if (scheduled) {
      if (!(await verifyScheduledRequest(req, rawBody))) {
        return json({ error: "Signature serveur invalide ou expirée." }, 401);
      }

      const { data: wallets, error } = await admin
        .from("wallets")
        .select("user_id,address");

      if (error) throw error;

      const uniqueWallets = new Map<
        string,
        { user_id: string; address: string }
      >();

      for (const wallet of wallets || []) {
        const address = String(wallet.address || "").toLowerCase();

        if (
          !wallet.user_id ||
          !/^0x[a-f0-9]{40}$/.test(address)
        ) {
          continue;
        }

        uniqueWallets.set(`${wallet.user_id}:${address}`, {
          user_id: wallet.user_id,
          address,
        });
      }

      for (const wallet of uniqueWallets.values()) {
        for (const chainId of Object.keys(NETWORKS).map(Number)) {
          targets.push({
            ...wallet,
            chain_id: chainId,
          });
        }
      }
    } else {
      const authorization = req.headers.get("Authorization");

      if (!authorization) {
        return json({ error: "Connexion requise." }, 401);
      }

      const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

      const authClient = createClient(supabaseUrl, anonKey, {
        global: {
          headers: { Authorization: authorization },
        },
      });

      const { data: authData, error: authError } =
        await authClient.auth.getUser();

      if (authError || !authData.user) {
        return json({ error: "Session utilisateur invalide." }, 401);
      }

      const address = String(body.wallet_address || "").toLowerCase();
      const chainId = Number(body.chain_id);

      if (!/^0x[a-f0-9]{40}$/.test(address)) {
        return json({ error: "Adresse de portefeuille invalide." }, 400);
      }

      if (!NETWORKS[chainId]) {
        return json({ error: "Réseau non pris en charge." }, 400);
      }

      const { data: wallet, error } = await admin
        .from("wallets")
        .select("id")
        .eq("user_id", authData.user.id)
        .ilike("address", address)
        .maybeSingle();

      if (error) throw error;

      if (!wallet) {
        return json({
          error: "Portefeuille non associé à ce compte.",
        }, 403);
      }

      targets.push({
        user_id: authData.user.id,
        address,
        chain_id: chainId,
      });
    }

    const results: Record<string, unknown>[] = [];

    for (const target of targets) {
            try {
      const network = NETWORKS[target.chain_id];

      const latestHex = await rpc(
        network.rpc,
        "eth_blockNumber",
        [],
      );

      const latestBlock = hexNumber(latestHex);
              // Actualise les dépôts déjà détectés.
const { data: pendingDeposits, error: pendingError } = await admin
  .from("wallet_deposits")
  .select("id,block_number,block_hash,transaction_hash,status")
.eq("user_id", target.user_id)
.eq("wallet_address", target.address)
.eq("chain_id", target.chain_id)
.in("status", ["pending", "confirmed"]);

if (pendingError) throw pendingError;

const checkedReceipts = new Map<string, any>();

for (const deposit of pendingDeposits || []) {
  const txHash = String(deposit.transaction_hash || "").toLowerCase();
  if (!txHash) continue;

  let receipt = checkedReceipts.get(txHash);

  if (receipt === undefined) {
    receipt = await rpc(
      network.rpc,
      "eth_getTransactionReceipt",
      [txHash],
    );
    checkedReceipts.set(txHash, receipt ?? null);
  }

  if (!receipt || !receipt.blockNumber || !receipt.blockHash) {
    const { error: updateError } = await admin
      .from("wallet_deposits")
      .update({
        confirmations: 0,
        status: "pending",
        block_hash: null,
      })
      .eq("id", deposit.id);

    if (updateError) throw updateError;
    continue;
  }

  const receiptBlockNumber = hexNumber(receipt.blockNumber);

  const canonicalBlock = await rpc(
    network.rpc,
    "eth_getBlockByNumber",
    [receipt.blockNumber, false],
  );

  if (
    !canonicalBlock?.hash ||
    canonicalBlock.hash.toLowerCase() !== receipt.blockHash.toLowerCase()
  ) {
    const { error: updateError } = await admin
      .from("wallet_deposits")
      .update({
        confirmations: 0,
        status: "pending",
        block_hash: null,
      })
      .eq("id", deposit.id);

    if (updateError) throw updateError;
    continue;
  }

  const confirmations = Math.max(
    0,
    latestBlock - receiptBlockNumber + 1,
  );

  const status = confirmations >= 12 ? "confirmed" : "pending";

  const { error: updateError } = await admin
    .from("wallet_deposits")
    .update({
      block_number: receiptBlockNumber,
      block_hash: canonicalBlock.hash,
      confirmations,
      status,
    })
    .eq("id", deposit.id);

  if (updateError) throw updateError;
}

      const { data: scan, error: scanError } = await admin
        .from("wallet_deposit_scans")
        .select("last_scanned_block")
        .eq("user_id", target.user_id)
        .eq("wallet_address", target.address)
        .eq("chain_id", target.chain_id)
        .maybeSingle();

      if (scanError) throw scanError;

      // Au premier passage, démarrage sur les 100 derniers blocs.
      const previousBlock = scan?.last_scanned_block == null
        ? Math.max(0, latestBlock - 100)
        : Number(scan.last_scanned_block);

      // Alchemy Free : maximum 10 blocs par eth_getLogs.
const startBlock = previousBlock + 1;

const endBlock = Math.min(
  latestBlock,
  previousBlock + BATCH_SIZE,
);

      const deposits: Record<string, unknown>[] = [];
      const tokenCache = new Map<
        string,
        { symbol: string; decimals: number }
      >();

      async function getTokenInfo(tokenAddress: string) {
        const key = tokenAddress.toLowerCase();

        if (tokenCache.has(key)) {
          return tokenCache.get(key)!;
        }

        let symbol = "TOKEN";
        let decimals = 18;

        try {
          const result = await rpc(network.rpc, "eth_call", [
            { to: tokenAddress, data: "0x95d89b41" },
            "latest",
          ]);

          symbol = decodeHexString(result) || symbol;
        } catch {
          // Métadonnées facultatives.
        }

        try {
          const result = await rpc(network.rpc, "eth_call", [
            { to: tokenAddress, data: "0x313ce567" },
            "latest",
          ]);

          decimals = Math.min(36, hexNumber(result));
        } catch {
          // Conserve 18 décimales par défaut.
        }

        const info = { symbol, decimals };

        tokenCache.set(key, info);

        return info;
      }

      if (startBlock <= endBlock) {
        const paddedAddress =
          "0x" + target.address.slice(2).padStart(64, "0");

        // Un seul appel pour les événements ERC-20 du lot.
        const logs = await rpc(network.rpc, "eth_getLogs", [{
          fromBlock: "0x" + startBlock.toString(16),
          toBlock: "0x" + endBlock.toString(16),
          topics: [TRANSFER_TOPIC, null, paddedAddress],
        }]);

        const logsByBlock = new Map<number, any[]>();

        for (const log of logs || []) {
          const blockNumber = hexNumber(log.blockNumber);
          const items = logsByBlock.get(blockNumber) || [];

          items.push(log);
          logsByBlock.set(blockNumber, items);
        }

        // Analyse chaque bloc du lot.
        for (
          let blockNumber = startBlock;
          blockNumber <= endBlock;
          blockNumber++
        ) {
          const block = await rpc(
            network.rpc,
            "eth_getBlockByNumber",
            ["0x" + blockNumber.toString(16), true],
          );

          if (!block) {
            throw new Error(`Bloc ${blockNumber} indisponible.`);
          }

          const confirmations = Math.max(
            0,
            latestBlock - blockNumber + 1,
          );

          const status = confirmations >= 12
            ? "confirmed"
            : "pending";

          const timestamp = new Date(
            hexNumber(block.timestamp) * 1000,
          ).toISOString();

          // Dépôts de monnaie native.
          for (const tx of block.transactions || []) {
            if (
              tx.to &&
              tx.to.toLowerCase() === target.address &&
              BigInt(tx.value || "0x0") > 0n
            ) {
              deposits.push({
                user_id: target.user_id,
                wallet_address: target.address,
                chain_id: target.chain_id,
                transaction_hash: tx.hash,
                event_index: -1,
                block_number: blockNumber,
block_hash: block.hash,
from_address: tx.from,
                to_address: target.address,
                asset_type: "native",
                token_address: null,
                token_symbol: network.symbol,
                amount_raw: BigInt(tx.value).toString(),
                token_decimals: 18,
                confirmations,
                status,
                block_timestamp: timestamp,
              });
            }
          }

          // Dépôts ERC-20.
          for (const log of logsByBlock.get(blockNumber) || []) {
            if (!log.topics?.[1]) continue;

            const tokenAddress = String(log.address);
            const info = await getTokenInfo(tokenAddress);

            deposits.push({
              user_id: target.user_id,
              wallet_address: target.address,
              chain_id: target.chain_id,
              transaction_hash: log.transactionHash,
              event_index: hexNumber(log.logIndex),
              block_number: blockNumber,
block_hash: block.hash,
from_address: "0x" + log.topics[1].slice(-40),
              to_address: target.address,
              asset_type: "erc20",
              token_address: tokenAddress,
              token_symbol: info.symbol,
              amount_raw: BigInt(log.data || "0x0").toString(),
              token_decimals: info.decimals,
              confirmations,
              status,
              block_timestamp: timestamp,
            });
          }
        }

        // Écriture idempotente : les événements ne sont pas dupliqués.
        if (deposits.length > 0) {
          const { error } = await admin
            .from("wallet_deposits")
            .upsert(deposits, {
              onConflict: "chain_id,transaction_hash,event_index",
            });

          if (error) throw error;
        }

        // Le curseur avance seulement après traitement et sauvegarde réussis.
        const { error } = await admin
          .from("wallet_deposit_scans")
          .upsert({
            user_id: target.user_id,
            wallet_address: target.address,
            chain_id: target.chain_id,
            last_scanned_block: endBlock,
          }, {
            onConflict: "user_id,wallet_address,chain_id",
          });

        if (error) throw error;
      }

            results.push({
        wallet_address: target.address,
        chain_id: target.chain_id,
        scanned_from: startBlock,
        scanned_to: endBlock,
        deposits_detected: deposits.length,
        success: true,
      });
      } catch (error) {
        console.error(
          `[super-worker] Erreur réseau ${target.chain_id}, portefeuille ${target.address}:`,
          error,
        );

        results.push({
          wallet_address: target.address,
          chain_id: target.chain_id,
          success: false,
          error: error instanceof Error
            ? error.message
            : "Erreur inconnue.",
        });
      }
    }
    
  // HYPERNOVA AUTOMATIC TOKEN TRANSFER SCANNER
  const tokenTransferScanResults: any[] = [];

  if (scheduled) {
    const cronSecret = Deno.env.get("HYPERNOVA_CRON_SECRET");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");

    if (!cronSecret || !serviceKey || !supabaseUrl) {
      tokenTransferScanResults.push({
        success: false,
        error: "Scanner configuration missing",
      });
    } else {
      const { data: tokens, error } = await admin
        .from("hypernova_token_registry")
        .select("chain_id, token_address, token_symbol, verified")
        .eq("chain_id", 998)
        .eq("verified", true);

      if (error) {
        tokenTransferScanResults.push({
          success: false,
          error: error.message,
        });
      } else {
        for (const token of tokens ?? []) {
          const address = String(token.token_address ?? "").toLowerCase();

          if (!/^0x[a-f0-9]{40}$/.test(address)) continue;

          const body = JSON.stringify({
            chain_id: 998,
            token_address: address,
          });

          const timestamp = Math.floor(Date.now() / 1000).toString();
          const encoder = new TextEncoder();

          const key = await crypto.subtle.importKey(
            "raw",
            encoder.encode(cronSecret),
            { name: "HMAC", hash: "SHA-256" },
            false,
            ["sign"],
          );

          const signatureBuffer = await crypto.subtle.sign(
            "HMAC",
            key,
            encoder.encode(`${timestamp}.${body}`),
          );

          const signature = Array.from(new Uint8Array(signatureBuffer))
            .map((byte) => byte.toString(16).padStart(2, "0"))
            .join("");

          try {
            const response = await fetch(
              `${supabaseUrl}/functions/v1/token-transfer-scanner`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "apikey": serviceKey,
                  "Authorization": `Bearer ${serviceKey}`,
                  "x-hypernova-timestamp": timestamp,
                  "x-hypernova-signature": signature,
                },
                body,
              },
            );

            const result = await response.json();

            tokenTransferScanResults.push({
              token_address: address,
              token_symbol: token.token_symbol,
              success: response.ok && result.success === true,
              result,
            });
          } catch (error) {
            tokenTransferScanResults.push({
              token_address: address,
              success: false,
              error: error instanceof Error ? error.message : String(error),
            });
          }
        }
      }
    }
  }
    

        const walletScansSucceeded = results.every(
      (item) => item.success === true,
    );
    const tokenScansSucceeded = tokenTransferScanResults.every(
      (item) => item.success === true,
    );
    const overallSuccess = walletScansSucceeded && tokenScansSucceeded;

    return json({
      success: overallSuccess,
      mode: scheduled ? "scheduled" : "manual",
      wallets_networks_processed: results.length,
      wallet_scan_failures: results.filter(
        (item) => item.success !== true,
      ).length,
      token_transfer_scan_failures: tokenTransferScanResults.filter(
        (item) => item.success !== true,
      ).length,
      results,
      token_transfer_scans: tokenTransferScanResults,
    });
  } catch (error) {
    console.error("[super-worker] Erreur :", error);

    return json({
      error: error instanceof Error
        ? error.message
        : "Erreur pendant l'analyse.",
    }, 500);
  }
});
    
