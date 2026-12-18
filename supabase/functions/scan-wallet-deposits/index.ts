
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};


const NETWORKS: Record<number, { rpc: string; symbol: string }> = {
  998: {
    rpc: Deno.env.get("ALCHEMY_HYPERLIQUID_TESTNET_RPC_URL") || "https://rpc.hyperliquid-testnet.xyz/evm",
    symbol: "HYPE",
  },
  11155111: {
    rpc: Deno.env.get("ALCHEMY_ETH_SEPOLIA_RPC_URL") || "https://rpc.sepolia.ethpandaops.io",
    symbol: "ETH",
  },
  97: {
    rpc: Deno.env.get("ALCHEMY_BNB_TESTNET_RPC_URL") || "https://bsc-prebsc-dataseed.bnbchain.org",
    symbol: "tBNB",
  },
  80002: {
    rpc: Deno.env.get("ALCHEMY_POLYGON_AMOY_RPC_URL") || "https://polygon-amoy.gateway.tenderly.co",
    symbol: "POL",
  },
  421614: {
    rpc: Deno.env.get("ALCHEMY_ARB_SEPOLIA_RPC_URL") || "https://sepolia-rollup.arbitrum.io/rpc",
    symbol: "ETH",
  },
};


const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

async function rpc(url: string, method: string, params: unknown[]) {
  let lastError = "RPC indisponible";

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });

      if (response.status === 429 || response.status >= 500) {
        lastError = `RPC HTTP ${response.status}`;
        if (attempt < 3) {
          await new Promise((resolve) =>
            setTimeout(resolve, 700 * (2 ** attempt))
          );
          continue;
        }
        throw new Error(lastError);
      }

      if (!response.ok) throw new Error(`RPC HTTP ${response.status}`);

      const data = await response.json();
      if (data.error) throw new Error(data.error.message || "RPC error");
      return data.result;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      if (attempt === 3 || !/429|fetch|temporar|timeout/i.test(lastError)) {
        throw error;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, 700 * (2 ** attempt))
      );
    }
  }

  throw new Error(lastError);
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    if (req.method !== "POST") {
      return json({ error: "Méthode non autorisée." }, 405);
    }

    const authorization = req.headers.get("Authorization");
    if (!authorization) return json({ error: "Connexion requise." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });

    const { data: authData, error: authError } =
      await authClient.auth.getUser();

    if (authError || !authData.user) {
      return json({ error: "Session utilisateur invalide." }, 401);
    }

    const user = authData.user;
    const admin = createClient(supabaseUrl, serviceKey);

    const body = await req.json();
    const walletAddress = String(body.wallet_address || "").toLowerCase();
    const chainId = Number(body.chain_id);

    if (!/^0x[a-f0-9]{40}$/.test(walletAddress)) {
      return json({ error: "Adresse de portefeuille invalide." }, 400);
    }

    const network = NETWORKS[chainId];
    if (!network) return json({ error: "Réseau non pris en charge." }, 400);

    // Vérifie que ce portefeuille appartient bien à l'utilisateur connecté.
    const { data: wallet, error: walletError } = await admin
      .from("wallets")
      .select("id")
      .eq("user_id", user.id)
      .ilike("address", walletAddress)
      .maybeSingle();

    if (walletError) throw walletError;
    if (!wallet) return json({ error: "Portefeuille non associé à ce compte." }, 403);

    const latestHex = await rpc(network.rpc, "eth_blockNumber", []);
    const latestBlock = hexNumber(latestHex);

        // Vérifie systématiquement les 100 blocs les plus récents.
    // Le curseur précédent ne doit plus retarder les nouveaux dépôts.
    const startBlock = Math.max(0, latestBlock - 99);
    const endBlock = latestBlock;
    const deposits: Record<string, unknown>[] = [];
    const blockCache = new Map<number, any>();
    const tokenCache = new Map<string, { symbol: string; decimals: number }>();

    async function getBlock(blockNumber: number) {
      if (!blockCache.has(blockNumber)) {
        const block = await rpc(
          network.rpc,
          "eth_getBlockByNumber",
          ["0x" + blockNumber.toString(16), true],
        );
        blockCache.set(blockNumber, block);
      }
      return blockCache.get(blockNumber);
    }

    async function getTokenInfo(tokenAddress: string) {
      const key = tokenAddress.toLowerCase();
      if (tokenCache.has(key)) return tokenCache.get(key)!;

      let symbol = "TOKEN";
      let decimals = 18;

      try {
        const result = await rpc(network.rpc, "eth_call", [
          { to: tokenAddress, data: "0x95d89b41" },
          "latest",
        ]);
        symbol = decodeHexString(result) || symbol;
      } catch { /* conserve le symbole par défaut */ }

      try {
        const result = await rpc(network.rpc, "eth_call", [
          { to: tokenAddress, data: "0x313ce567" },
          "latest",
        ]);
        decimals = Math.min(36, hexNumber(result));
      } catch { /* conserve 18 décimales */ }

      const info = { symbol, decimals };
      tokenCache.set(key, info);
      return info;
    }

    for (let blockNumber = startBlock; blockNumber <= endBlock; blockNumber++) {
      const block = await getBlock(blockNumber);
      if (!block) continue;

      const confirmations = Math.max(0, latestBlock - blockNumber + 1);
      const status = confirmations >= 12 ? "confirmed" : "pending";
      const timestamp = new Date(hexNumber(block.timestamp) * 1000).toISOString();

      // Dépôts de monnaie native.
      for (const tx of block.transactions || []) {
        if (
          tx.to &&
          tx.to.toLowerCase() === walletAddress &&
          BigInt(tx.value || "0x0") > 0n
        ) {
          deposits.push({
            user_id: user.id,
            wallet_address: walletAddress,
            chain_id: chainId,
            transaction_hash: tx.hash,
            event_index: -1,
            block_number: blockNumber,
            from_address: tx.from,
            to_address: walletAddress,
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

            // Dépôts ERC-20 : une seule requête pour les 100 blocs.
      if (blockNumber === startBlock) {
        const paddedAddress =
          "0x" + walletAddress.slice(2).padStart(64, "0");

        const logs = await rpc(network.rpc, "eth_getLogs", [{
          fromBlock: "0x" + startBlock.toString(16),
          toBlock: "0x" + endBlock.toString(16),
          topics: [TRANSFER_TOPIC, null, paddedAddress],
        }]);

        for (const log of logs || []) {
          const logBlockNumber = hexNumber(log.blockNumber);
          const logBlock = await getBlock(logBlockNumber);
          if (!logBlock) continue;

          const logConfirmations =
            Math.max(0, latestBlock - logBlockNumber + 1);

          const logTimestamp = new Date(
            hexNumber(logBlock.timestamp) * 1000
          ).toISOString();

          const tokenAddress = log.address;
          const info = await getTokenInfo(tokenAddress);

          deposits.push({
            user_id: user.id,
            wallet_address: walletAddress,
            chain_id: chainId,
            transaction_hash: log.transactionHash,
            event_index: hexNumber(log.logIndex),
            block_number: logBlockNumber,
            from_address: "0x" + log.topics[1].slice(-40),
            to_address: walletAddress,
            asset_type: "erc20",
            token_address: tokenAddress,
            token_symbol: info.symbol,
            amount_raw: BigInt(log.data || "0x0").toString(),
            token_decimals: info.decimals,
            confirmations: logConfirmations,
            status: logConfirmations >= 12 ? "confirmed" : "pending",
            block_timestamp: logTimestamp,
          });
        }
      }
        const tokenAddress = log.address;
        const info = await getTokenInfo(tokenAddress);
        const amountRaw = BigInt(log.data || "0x0").toString();

        deposits.push({
          user_id: user.id,
          wallet_address: walletAddress,
          chain_id: chainId,
          transaction_hash: log.transactionHash,
          event_index: hexNumber(log.logIndex),
          block_number: blockNumber,
          from_address: "0x" + log.topics[1].slice(-40),
          to_address: walletAddress,
          asset_type: "erc20",
          token_address: tokenAddress,
          token_symbol: info.symbol,
          amount_raw: amountRaw,
          token_decimals: info.decimals,
          confirmations,
          status,
          block_timestamp: timestamp,
        });
      }
    }
    // Actualise les confirmations des dépôts déjà enregistrés.
const { data: pendingDeposits, error: pendingError } = await admin
  .from("wallet_deposits")
  .select("transaction_hash,event_index,block_number")
  .eq("user_id", user.id)
  .eq("wallet_address", walletAddress)
  .eq("chain_id", chainId)
  .eq("status", "pending");

if (pendingError) throw pendingError;

for (const deposit of pendingDeposits || []) {
  const confirmations = Math.max(
    0,
    latestBlock - Number(deposit.block_number) + 1
  );

  const status = confirmations >= 12 ? "confirmed" : "pending";

  const { error } = await admin
    .from("wallet_deposits")
    .update({ confirmations, status })
    .eq("user_id", user.id)
    .eq("wallet_address", walletAddress)
    .eq("chain_id", chainId)
    .eq("transaction_hash", deposit.transaction_hash)
    .eq("event_index", deposit.event_index);

  if (error) throw error;
}

    // Enregistre les dépôts et actualise les confirmations des événements revus.
    if (deposits.length > 0) {
      const { error: insertError } = await admin
        .from("wallet_deposits")
        .upsert(deposits, {
          onConflict: "chain_id,transaction_hash,event_index",
        });
      if (insertError) throw insertError;
    }
    
    // Synchronise le curseur partagé après une analyse manuelle réussie.
    const newCursor = endBlock;
    const { error: cursorError } = await admin
      .from("wallet_deposit_scans")
      .upsert({
        user_id: user.id,
        wallet_address: walletAddress,
        chain_id: chainId,
        last_scanned_block: newCursor,
        updated_at: new Date().toISOString(),
      }, {
        onConflict: "user_id,wallet_address,chain_id",
      });

    if (cursorError) throw cursorError;
    


    return json({
      success: true,
      chain_id: chainId,
      scanned_from: startBlock,
      scanned_to: endBlock,
      deposits_detected: deposits.length,
      message: "Analyse terminée.",
    });
    } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    const safeMessage = rawMessage.replace(/https?:\/\/\S+/g, "[URL masquée]");
    console.error("scan-wallet-deposits failed:", safeMessage);

    return json({
      error: safeMessage || "Erreur pendant l'analyse.",
    }, 500);
  }
});
