
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-hypernova-timestamp, x-hypernova-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const RPC_URL = "https://rpc.hyperliquid-testnet.xyz/evm";
const CHAIN_ID = 998;

// ERC-20 Transfer(address,address,uint256)
const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

// Plage limitée pour éviter les réponses RPC trop volumineuses.
const BATCH_SIZE = 50;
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


async function rpcRequest(
  rpcUrl: string,
  method: string,
  params: unknown[],
) {
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params,
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`RPC HTTP ${response.status}`);
  }

  const result = await response.json();

  if (result.error) {
    throw new Error(result.error.message || "Erreur RPC");
  }

  return result.result;
}

async function createRpcClient() {
  const rpcUrls = [
    RPC_URL,
    "https://rpcs.chain.link/hyperevm/testnet",
  ];

  const errors: string[] = [];

  for (const rpcUrl of rpcUrls) {
    try {
      await rpcRequest(rpcUrl, "eth_blockNumber", []);

      // Le même fournisseur sera utilisé pendant toute l'analyse.
      return (method: string, params: unknown[]) =>
        rpcRequest(rpcUrl, method, params);
    } catch (error) {
      errors.push(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  throw new Error(
    `Aucun RPC HyperEVM disponible : ${errors.join(" | ")}`,
  );
}


function hexNumber(value: string): number {
  return Number(BigInt(value || "0x0"));
}

function decodeString(value: string): string {
  if (typeof value !== "string" || !value.startsWith("0x")) {
    return "";
  }

  const hex = value.slice(2);

  try {
    const offset = Number(BigInt("0x" + hex.slice(0, 64))) * 2;
    const length = Number(BigInt("0x" + hex.slice(offset, offset + 64)));
    const content = hex.slice(offset + 64, offset + 64 + length * 2);

    if (content) {
      return new TextDecoder().decode(
        Uint8Array.from(
          content.match(/.{2}/g) || [],
          (byte) => parseInt(byte, 16),
        ),
      ).replace(/\0/g, "").trim();
    }
  } catch {
    // Essaie le format bytes32.
  }

  try {
    return new TextDecoder().decode(
      Uint8Array.from(
        hex.slice(0, 64).match(/.{2}/g) || [],
        (byte) => parseInt(byte, 16),
      ),
    ).replace(/\0/g, "").trim();
  } catch {
    return "";
  }
}

function topicAddress(topic: string): string {
  if (!/^0x[a-fA-F0-9]{64}$/.test(topic)) {
    throw new Error("Adresse d'événement invalide.");
  }

  return "0x" + topic.slice(-40).toLowerCase();
}

Deno.serve(async (req) => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return json({ error: "Méthode non autorisée." }, 405);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !anonKey || !serviceKey) {
      throw new Error("Configuration Supabase incomplète.");
    }

    
    // Les appels planifiés utilisent une signature HMAC horodatée.
    // Les appels manuels conservent l'authentification administrateur.
    const rawBody = await req.text();
    const timestampHeader = req.headers.get("x-hypernova-timestamp");
    const signatureHeader = req.headers.get("x-hypernova-signature");
    const hasScheduledHeaders = Boolean(timestampHeader || signatureHeader);
    let isScheduledRequest = false;

    if (hasScheduledHeaders) {
      try {
        isScheduledRequest = await verifyScheduledRequest(req, rawBody);
      } catch {
        isScheduledRequest = false;
      }

      if (!isScheduledRequest) {
        return json({ error: "Signature du déclenchement automatique invalide." }, 401);
      }
    } else {
      const authorization = req.headers.get("Authorization");

      if (!authorization) {
        return json({ error: "Connexion requise." }, 401);
      }

      const authClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authorization } },
      });

      const { data: authData, error: authError } =
        await authClient.auth.getUser();

      if (authError || !authData.user) {
        return json({ error: "Session utilisateur invalide." }, 401);
      }

      const { data: isAdmin, error: adminError } =
        await authClient.rpc("is_hypernova_admin");

      if (adminError || isAdmin !== true) {
        return json({ error: "Accès administrateur refusé." }, 403);
      }
    }

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return json({ error: "Corps JSON invalide." }, 400);
    }
    

    const chainId = Number(body.chain_id);
    const tokenAddress = String(body.token_address || "").toLowerCase();

    if (chainId !== CHAIN_ID) {
      return json({
        error: "Seul HyperEVM Testnet (998) est pris en charge.",
      }, 400);
    }

    if (!/^0x[a-f0-9]{40}$/.test(tokenAddress)) {
      return json({ error: "Adresse du token invalide." }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey);

    // Seuls les contrats enregistrés et vérifiés sont acceptés.
    const { data: registeredToken, error: registryError } = await admin
      .from("hypernova_token_registry")
      .select("token_symbol, token_address, deployment_block, verified")
      .eq("chain_id", chainId)
      .ilike("token_address", tokenAddress)
      .eq("verified", true)
      .maybeSingle();

    if (registryError) throw registryError;

    if (!registeredToken) {
      return json({
        error: "Contrat absent du registre ou non vérifié.",
      }, 403);
    }

    const deploymentBlock = Number(registeredToken.deployment_block);

    if (!Number.isSafeInteger(deploymentBlock) || deploymentBlock < 1) {
      throw new Error("Bloc de déploiement invalide.");
    }
    const rpc = await createRpcClient();

    // Vérification de l'existence du contrat.
    const contractCode = await rpc("eth_getCode", [
      tokenAddress,
      "latest",
    ]);

    if (
      typeof contractCode !== "string" ||
      contractCode === "0x" ||
      /^0x0*$/.test(contractCode)
    ) {
      return json({
        error: "Aucun contrat trouvé à cette adresse.",
      }, 400);
    }

    const latestBlock = hexNumber(
      await rpc("eth_blockNumber", []),
    );

    if (deploymentBlock > latestBlock) {
      return json({
        error: "Bloc de déploiement supérieur au dernier bloc.",
      }, 400);
    }

    // Curseur indépendant : ne touche pas au scanner de mint.
    const { data: scan, error: scanError } = await admin
      .from("hypernova_token_transfer_scans")
      .select("last_scanned_block")
      .eq("chain_id", chainId)
      .ilike("token_address", tokenAddress)
      .maybeSingle();

    if (scanError) throw scanError;

    const previousBlock = scan?.last_scanned_block == null
      ? deploymentBlock - 1
      : Number(scan.last_scanned_block);

    if (
      !Number.isSafeInteger(previousBlock) ||
      previousBlock < deploymentBlock - 1 ||
      previousBlock > latestBlock
    ) {
      return json({
        error: "Curseur invalide. Vérification administrateur requise.",
      }, 409);
    }

    const startBlock = previousBlock + 1;
    const endBlock = Math.min(
      latestBlock,
      previousBlock + BATCH_SIZE,
    );

    if (startBlock > endBlock) {
      return json({
        success: true,
        message: "Aucun nouveau bloc à analyser.",
        scanned_from: startBlock,
        scanned_to: previousBlock,
        transfer_events_detected: 0,
      });
    }

    // Métadonnées du token.
    let symbol = registeredToken.token_symbol || "TOKEN";

    try {
      symbol = decodeString(
        await rpc("eth_call", [
          { to: tokenAddress, data: "0x95d89b41" },
          "latest",
        ]),
      ) || symbol;
    } catch {
      // Le symbole du registre reste disponible.
    }

    const decimals = hexNumber(
      await rpc("eth_call", [
        { to: tokenAddress, data: "0x313ce567" },
        "latest",
      ]),
    );

    if (
      !Number.isSafeInteger(decimals) ||
      decimals < 0 ||
      decimals > 36
    ) {
      throw new Error("Décimales du token invalides.");
    }

    // Recherche de TOUS les événements Transfer.
    // Aucun filtre sur l'adresse zéro : les mint sont aussi détectés.
    const logs = await rpc("eth_getLogs", [{
      address: tokenAddress,
      fromBlock: "0x" + startBlock.toString(16),
      toBlock: "0x" + endBlock.toString(16),
      topics: [TRANSFER_TOPIC],
    }]);

    if (!Array.isArray(logs)) {
      throw new Error("Réponse eth_getLogs invalide.");
    }

    const events: Record<string, unknown>[] = [];
    const blockCache = new Map<number, any>();

    for (const log of logs) {
      if (
        !Array.isArray(log.topics) ||
        log.topics.length !== 3 ||
        typeof log.topics[0] !== "string" ||
        log.topics[0].toLowerCase() !== TRANSFER_TOPIC ||
        typeof log.address !== "string" ||
        log.address.toLowerCase() !== tokenAddress ||
        typeof log.data !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(log.data) ||
        typeof log.transactionHash !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(log.transactionHash) ||
        typeof log.blockHash !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(log.blockHash) ||
        typeof log.blockNumber !== "string" ||
        !/^0x[0-9a-fA-F]+$/.test(log.blockNumber) ||
        typeof log.logIndex !== "string" ||
        !/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(log.logIndex) ||
        log.removed === true
      ) {
        throw new Error("Événement Transfer invalide.");
      }

      const fromAddress = topicAddress(log.topics[1]);
      const toAddress = topicAddress(log.topics[2]);

      const blockNumber = hexNumber(log.blockNumber);
      const eventIndex = hexNumber(log.logIndex);

      if (
        !Number.isSafeInteger(blockNumber) ||
        blockNumber < startBlock ||
        blockNumber > endBlock ||
        !Number.isSafeInteger(eventIndex) ||
        eventIndex < 0
      ) {
        throw new Error("Bloc ou index d'événement invalide.");
      }

      // Vérification du bloc source et de son horodatage.
      let block = blockCache.get(blockNumber);

      if (!block) {
        block = await rpc("eth_getBlockByNumber", [
          "0x" + blockNumber.toString(16),
          false,
        ]);

        if (
          !block ||
          typeof block.timestamp !== "string" ||
          !/^0x[0-9a-fA-F]+$/.test(block.timestamp) ||
          typeof block.hash !== "string" ||
          block.hash.toLowerCase() !== log.blockHash.toLowerCase()
        ) {
          throw new Error("Bloc source de l'événement invalide.");
        }

        blockCache.set(blockNumber, block);
      }

      const amountRaw = BigInt(log.data);

      events.push({
        chain_id: chainId,
        token_address: tokenAddress,
        token_symbol: symbol,
        token_decimals: decimals,
        transaction_hash: log.transactionHash.toLowerCase(),
        event_index: eventIndex,
        block_number: blockNumber,
        block_timestamp: new Date(
          hexNumber(block.timestamp) * 1000,
        ).toISOString(),
        from_address: fromAddress,
        to_address: toAddress,
        amount_raw: amountRaw.toString(),
      });
    }

    // Enregistrement idempotent : les événements déjà connus
    // ne sont pas dupliqués.
    if (events.length > 0) {
      const { error: insertError } = await admin
        .from("hypernova_token_transfers")
        .upsert(events, {
          onConflict: "chain_id,transaction_hash,event_index",
        });

      if (insertError) throw insertError;
    }

    // Le curseur avance uniquement après l'enregistrement réussi.
    const { error: cursorError } = await admin
      .from("hypernova_token_transfer_scans")
      .upsert({
        chain_id: chainId,
        token_address: tokenAddress,
        last_scanned_block: endBlock,
        last_scan_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, {
        onConflict: "chain_id,token_address",
      });

    if (cursorError) throw cursorError;

    return json({
      success: true,
      chain_id: chainId,
      token_address: tokenAddress,
      token_symbol: symbol,
      scanned_from: startBlock,
      scanned_to: endBlock,
      transfer_events_detected: events.length,
      message: "Analyse des transferts terminée.",
    });
  } catch (error) {
    console.error("[token-transfer-scanner]", error);

    return json({
      error: error instanceof Error
        ? error.message
        : "Erreur pendant l'analyse des transferts.",
    }, 500);
  }
});
      
