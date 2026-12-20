
import { createClient } from "jsr:@supabase/supabase-js@2";
import { Interface } from "npm:ethers@6.13.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-hypernova-timestamp, x-hypernova-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const CHAIN_ID = 998;
const RPC_URL =
  Deno.env.get("HYPEREVM_TESTNET_RPC_URL") ||
  "https://rpc.hyperliquid-testnet.xyz/evm";

const BATCH_SIZE = 10;

const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const ZERO_ADDRESS_TOPIC = "0x" + "0".repeat(64);

const mintInterface = new Interface([
  "function mint(address recipient,uint256 amount,bytes32 allocation)",
]);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function hexNumber(value: string): number {
  return Number(BigInt(value || "0x0"));
}

function formatAmount(raw: bigint, decimals: number): string {
  const divisor = 10n ** BigInt(decimals);
  const whole = raw / divisor;
  const fraction = (raw % divisor)
    .toString()
    .padStart(decimals, "0")
    .replace(/0+$/, "");

  return fraction ? `${whole}.${fraction}` : whole.toString();
}

function decodeBytes32(value: string): string {
  const clean = value.replace(/(00)+$/, "");

  return new TextDecoder().decode(
    Uint8Array.from(
      clean.match(/.{2}/g) || [],
      (byte) => parseInt(byte, 16),
    ),
  ).replace(/\0/g, "").trim();
}

function hexToBytes(value: string): Uint8Array {
  const clean = value.startsWith("0x") ? value.slice(2) : value;

  if (!/^[0-9a-f]+$/i.test(clean) || clean.length % 2 !== 0) {
    throw new Error("Signature HMAC invalide.");
  }

  return Uint8Array.from(
    clean.match(/.{2}/g) || [],
    (byte) => parseInt(byte, 16),
  );
}

async function verifyScheduledRequest(
  req: Request,
  rawBody: string,
): Promise<boolean> {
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

async function rpc(method: string, params: unknown[]) {
  const response = await fetch(RPC_URL, {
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

  const result = await response.json();

  if (result.error) {
    throw new Error(result.error.message || "Erreur RPC.");
  }

  return result.result;
}

Deno.serve(async (req) => {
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

    const rawBody = await req.text();

    let body: Record<string, unknown>;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return json({ error: "Corps JSON invalide." }, 400);
    }

    const scheduled = body.mode === "scheduled";

    if (scheduled) {
      if (!(await verifyScheduledRequest(req, rawBody))) {
        return json({ error: "Signature serveur invalide ou expirée." }, 401);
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

    const { data: registeredToken, error: registryError } = await admin
      .from("hypernova_token_registry")
      .select("token_symbol, token_address, deployment_block, verified")
      .eq("chain_id", CHAIN_ID)
      .ilike("token_address", tokenAddress)
      .eq("verified", true)
      .maybeSingle();

    if (registryError) throw registryError;

    if (!registeredToken) {
      return json({
        error: "Contrat absent du registre ou non vérifié.",
      }, 403);
    }

    const latestBlock = hexNumber(await rpc("eth_blockNumber", []));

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
        error: "Aucun contrat déployé à cette adresse.",
      }, 400);
    }

    const deploymentBlock = Number(registeredToken.deployment_block);

    if (
      !Number.isSafeInteger(deploymentBlock) ||
      deploymentBlock < 1 ||
      deploymentBlock > latestBlock
    ) {
      return json({ error: "Bloc de déploiement invalide." }, 400);
    }

    const { data: scan, error: scanError } = await admin
      .from("hypernova_mint_scans")
      .select("last_scanned_block")
      .eq("chain_id", CHAIN_ID)
      .eq("token_address", tokenAddress)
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
        error: "Curseur de scan invalide. Vérification nécessaire.",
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
        mint_events_detected: 0,
      });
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
      decimals > 255
    ) {
      throw new Error("Décimales du token invalides.");
    }

    const logs = await rpc("eth_getLogs", [{
      address: tokenAddress,
      fromBlock: "0x" + startBlock.toString(16),
      toBlock: "0x" + endBlock.toString(16),
      topics: [TRANSFER_TOPIC, ZERO_ADDRESS_TOPIC],
    }]);

    if (!Array.isArray(logs)) {
      throw new Error("Réponse RPC des événements invalide.");
    }

    const events: Record<string, unknown>[] = [];
    const blockCache = new Map<number, any>();

    for (const log of logs) {
      if (
        !Array.isArray(log.topics) ||
        log.topics.length !== 3 ||
        typeof log.topics[0] !== "string" ||
        log.topics[0].toLowerCase() !== TRANSFER_TOPIC ||
        typeof log.topics[1] !== "string" ||
        log.topics[1].toLowerCase() !== ZERO_ADDRESS_TOPIC ||
        typeof log.topics[2] !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(log.topics[2]) ||
        typeof log.data !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(log.data) ||
        typeof log.transactionHash !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(log.transactionHash) ||
        typeof log.blockHash !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(log.blockHash) ||
        typeof log.blockNumber !== "string" ||
        typeof log.logIndex !== "string" ||
        log.removed === true ||
        typeof log.address !== "string" ||
        log.address.toLowerCase() !== tokenAddress
      ) {
        throw new Error("Événement Mint invalide.");
      }

      const blockNumber = hexNumber(log.blockNumber);
      const eventIndex = hexNumber(log.logIndex);

      if (
        !Number.isSafeInteger(blockNumber) ||
        blockNumber < startBlock ||
        blockNumber > endBlock ||
        !Number.isSafeInteger(eventIndex) ||
        eventIndex < 0
      ) {
        throw new Error("Bloc ou index Mint invalide.");
      }

      let block = blockCache.get(blockNumber);

      if (!block) {
        block = await rpc("eth_getBlockByNumber", [
          "0x" + blockNumber.toString(16),
          false,
        ]);

        if (!block || typeof block.timestamp !== "string") {
          throw new Error("Bloc source indisponible.");
        }

        blockCache.set(blockNumber, block);
      }

      if (
        typeof block.hash !== "string" ||
        block.hash.toLowerCase() !== log.blockHash.toLowerCase()
      ) {
        throw new Error("Hash du bloc incohérent.");
      }

      const recipientAddress =
        "0x" + log.topics[2].slice(-40);

      if (!/^0x[a-fA-F0-9]{40}$/.test(recipientAddress)) {
        throw new Error("Adresse destinataire invalide.");
      }

      const amountRaw = BigInt(log.data);

      if (amountRaw <= 0n) {
        throw new Error("Montant Mint nul ou invalide.");
      }

      const [transaction, receipt] = await Promise.all([
        rpc("eth_getTransactionByHash", [log.transactionHash]),
        rpc("eth_getTransactionReceipt", [log.transactionHash]),
      ]);

      if (!transaction || !receipt) {
        throw new Error("Transaction ou reçu indisponible.");
      }

      if (
        typeof transaction.from !== "string" ||
        !/^0x[a-fA-F0-9]{40}$/.test(transaction.from) ||
        typeof transaction.to !== "string" ||
        transaction.to.toLowerCase() !== tokenAddress ||
        typeof transaction.input !== "string" ||
        typeof receipt.status !== "string" ||
        hexNumber(receipt.status) !== 1 ||
        typeof receipt.gasUsed !== "string" ||
        typeof receipt.blockHash !== "string" ||
        receipt.blockHash.toLowerCase() !== log.blockHash.toLowerCase() ||
        typeof receipt.blockNumber !== "string" ||
        hexNumber(receipt.blockNumber) !== blockNumber
      ) {
        throw new Error("Reçu ou transaction Mint incohérent.");
      }

      const parsed = mintInterface.parseTransaction({
        data: transaction.input,
      });

      if (!parsed) {
        throw new Error("Fonction Mint non reconnue.");
      }

      const decodedRecipient = String(parsed.args[0]).toLowerCase();
      const decodedAmount = BigInt(parsed.args[1].toString());
      const allocation = decodeBytes32(String(parsed.args[2]));

      if (
        decodedRecipient !== recipientAddress.toLowerCase() ||
        decodedAmount !== amountRaw
      ) {
        throw new Error("Paramètres Mint différents de l'événement.");
      }

      const gasUsed = BigInt(receipt.gasUsed);
      const gasPrice = BigInt(
        receipt.effectiveGasPrice ||
        transaction.gasPrice ||
        "0x0",
      );

      const transactionFee = gasUsed * gasPrice;

      events.push({
        chain_id: CHAIN_ID,
        token_symbol: registeredToken.token_symbol || "TOKEN",
        token_address: tokenAddress,
        transaction_hash: log.transactionHash,
        event_index: eventIndex,
        block_number: blockNumber,
        block_hash: log.blockHash,
        minter_address: transaction.from.toLowerCase(),
        recipient_address: recipientAddress.toLowerCase(),
        amount_raw: amountRaw.toString(),
        amount_formatted: formatAmount(amountRaw, decimals),
        block_timestamp: new Date(
          hexNumber(block.timestamp) * 1000,
        ).toISOString(),
        allocation,
        gas_used: gasUsed.toString(),
        gas_price_wei: gasPrice.toString(),
        transaction_fee_wei: transactionFee.toString(),
        fee_currency: "HYPE",
        confirmations: Math.max(0, latestBlock - blockNumber + 1),
        transaction_status: "success",
      });
    }

    if (events.length > 0) {
      const { error } = await admin
        .from("hypernova_mint_events")
        .upsert(events, {
          onConflict: "chain_id,transaction_hash,event_index",
        });

      if (error) throw error;
    }

    const { error: cursorError } = await admin
      .from("hypernova_mint_scans")
      .upsert({
        chain_id: CHAIN_ID,
        token_address: tokenAddress,
        last_scanned_block: endBlock,
        updated_at: new Date().toISOString(),
      }, {
        onConflict: "chain_id,token_address",
      });

    if (cursorError) throw cursorError;

    return json({
      success: true,
      mode: scheduled ? "scheduled" : "manual",
      chain_id: CHAIN_ID,
      token_address: tokenAddress,
      token_symbol: registeredToken.token_symbol,
      scanned_from: startBlock,
      scanned_to: endBlock,
      mint_events_detected: events.length,
      saved: events.length,
    });
  } catch (error) {
    console.error("[mint-scanner]", error);

    return json({
      success: false,
      error: error instanceof Error
        ? error.message
        : "Erreur pendant le scan Mint.",
    }, 500);
  }
});

