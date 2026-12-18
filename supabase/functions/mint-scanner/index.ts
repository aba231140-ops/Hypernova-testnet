
import { createClient } from "jsr:@supabase/supabase-js@2";
import { Interface } from "npm:ethers@6.13.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const RPC_URL = "https://rpc.hyperliquid-testnet.xyz/evm";
const CHAIN_ID = 998;
const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO_ADDRESS_TOPIC = "0x" + "0".repeat(64);
const BATCH_SIZE = 10;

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
    throw new Error(result.error.message || "RPC error");
  }

  return result.result;
}

function hexNumber(value: string): number {
  return Number(BigInt(value || "0x0"));
}

function decodeString(value: string): string {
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

function formatAmount(raw: bigint, decimals: number): string {
  const divisor = 10n ** BigInt(decimals);
  const whole = raw / divisor;
  const fraction = (raw % divisor)
    .toString()
    .padStart(decimals, "0")
    .replace(/0+$/, "");

  return fraction ? `${whole}.${fraction}` : whole.toString();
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

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !anonKey || !serviceKey) {
      throw new Error("Configuration Supabase incomplète.");
    }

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

    const body = await req.json();

    const chainId = Number(body.chain_id);
    const tokenAddress = String(body.token_address || "").toLowerCase();

    if (chainId !== CHAIN_ID) {
      return json({ error: "Seul HyperEVM Testnet (998) est pris en charge." }, 400);
    }

    if (!/^0x[a-f0-9]{40}$/.test(tokenAddress)) {
      return json({ error: "Adresse du token invalide." }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey);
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

    const latestBlock = hexNumber(
      await rpc("eth_blockNumber", []),
    );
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
        error: "Aucun contrat déployé à cette adresse sur HyperEVM Testnet.",
      }, 400);
    }

    const { data: scan, error: scanError } = await admin
      .from("hypernova_mint_scans")
      .select("last_scanned_block")
      .eq("chain_id", chainId)
      .eq("token_address", tokenAddress)
      .maybeSingle();

    if (scanError) throw scanError;

            const deploymentBlock = Number(registeredToken.deployment_block);

    if (
      !Number.isSafeInteger(deploymentBlock) ||
      deploymentBlock < 1
    ) {
      return json({
        error: "Bloc de déploiement invalide dans le registre.",
      }, 500);
    }
        if (deploymentBlock > latestBlock) {
      return json({
        error: "Le bloc de déploiement est supérieur au dernier bloc du réseau.",
      }, 400);
        }

        const lastScannedBlock = scan?.last_scanned_block == null
      ? deploymentBlock - 1
      : Number(scan.last_scanned_block);

    if (
      !Number.isSafeInteger(lastScannedBlock) ||
      lastScannedBlock < deploymentBlock - 1 ||
      lastScannedBlock > latestBlock
    ) {
      return json({
        error: "Curseur de scan invalide. Vérification administrateur requise.",
      }, 409);
    }

    const previousBlock = lastScannedBlock;

    const startBlock = previousBlock + 1;
    const endBlock = Math.min(latestBlock, previousBlock + BATCH_SIZE);

    if (startBlock > endBlock) {
      return json({
        success: true,
        message: "Aucun nouveau bloc à analyser.",
        scanned_from: startBlock,
        scanned_to: previousBlock,
        mint_events_detected: 0,
      });
    }

    let symbol = "TOKEN";
    let decimals = 18;

    try {
      symbol = decodeString(
        await rpc("eth_call", [
          { to: tokenAddress, data: "0x95d89b41" },
          "latest",
        ]),
      ) || symbol;
    } catch {
      // Le symbole est facultatif.
    }

    decimals = hexNumber(
  await rpc("eth_call", [
    { to: tokenAddress, data: "0x313ce567" },
    "latest",
  ]),
);

if (!Number.isSafeInteger(decimals) || decimals < 0 || decimals > 255) {
  throw new Error("Nombre de décimales du token invalide.");
}

    const logs = await rpc("eth_getLogs", [{
      address: tokenAddress,
      fromBlock: "0x" + startBlock.toString(16),
      toBlock: "0x" + endBlock.toString(16),
      topics: [TRANSFER_TOPIC, ZERO_ADDRESS_TOPIC],
    }]);

    const events: Record<string, unknown>[] = [];
        const blockCache = new Map<number, any>();
        for (const log of logs || []) {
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
log.removed === true ||
typeof log.logIndex !== "string" ||
!/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(log.logIndex) ||
        typeof log.address !== "string" ||
        log.address.toLowerCase() !== tokenAddress
      ) {
        throw new Error("Événement Mint invalide ou contrat incorrect.");
      }
          if (
  typeof log.blockNumber !== "string" ||
  !/^0x[0-9a-fA-F]+$/.test(log.blockNumber)
) {
  throw new Error("Numéro de bloc Mint invalide.");
          }
          const eventIndex = hexNumber(log.logIndex);

if (!Number.isSafeInteger(eventIndex) || eventIndex < 0) {
  throw new Error("Index de l'événement Mint invalide.");
}

      const blockNumber = hexNumber(log.blockNumber);
          if (
  !Number.isSafeInteger(blockNumber) ||
  blockNumber < startBlock ||
  blockNumber > endBlock
) {
  throw new Error("Événement Mint hors de la plage de scan.");
          }
      let block = blockCache.get(blockNumber);

      if (!block) {
        block = await rpc("eth_getBlockByNumber", [
          "0x" + blockNumber.toString(16),
          false,
        ]);
        if (!block) {
  throw new Error(`Bloc ${blockNumber} indisponible.`);
        }

        if (
  typeof block.timestamp !== "string" ||
  !/^0x[0-9a-fA-F]+$/.test(block.timestamp)
) {
  throw new Error("Horodatage du bloc Mint invalide.");
        }

                blockCache.set(blockNumber, block);
      }

      if (
        typeof block.hash !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(block.hash) ||
        block.hash.toLowerCase() !== log.blockHash.toLowerCase()
      ) {
        throw new Error("Le bloc source de l'événement Mint ne correspond pas.");
      }

      const recipientAddress = "0x" + log.topics[2].slice(-40);

if (!/^0x[a-f0-9]{40}$/.test(recipientAddress)) {
  throw new Error("Adresse du destinataire Mint invalide.");
}

      const amountRaw = BigInt(log.data || "0x0");
          if (amountRaw <= 0n) {
  throw new Error("Montant Mint invalide ou nul.");
          }
          if (!Number.isSafeInteger(decimals) || decimals < 0 || decimals > 255) {
  throw new Error("Nombre de décimales du token invalide.");
          }

            const [transaction, receipt] = await Promise.all([
        rpc("eth_getTransactionByHash", [log.transactionHash]),
        rpc("eth_getTransactionReceipt", [log.transactionHash]),
      ]);

      if (!transaction || !receipt) {
        throw new Error("Transaction ou reçu Mint indisponible.");
      }

            if (
        typeof transaction.from !== "string" ||
        !/^0x[a-fA-F0-9]{40}$/.test(transaction.from) ||
        typeof receipt.status !== "string" ||
        hexNumber(receipt.status) !== 1 ||
        typeof receipt.gasUsed !== "string" ||
        typeof receipt.effectiveGasPrice !== "string" ||
        typeof receipt.blockHash !== "string" ||
        receipt.blockHash.toLowerCase() !== log.blockHash.toLowerCase() ||
        typeof receipt.blockNumber !== "string" ||
        hexNumber(receipt.blockNumber) !== blockNumber
      ) {
        throw new Error("Détails du reçu Mint invalides ou incohérents.");
            }
                if (
        typeof transaction.to !== "string" ||
        transaction.to.toLowerCase() !== tokenAddress ||
        typeof transaction.input !== "string" ||
        !/^0x[0-9a-fA-F]+$/.test(transaction.input)
      ) {
        throw new Error("Données de transaction Mint invalides.");
      }
                const mintInterface = new Interface([
        "function mint(address recipient,uint256 amount,bytes32 allocation)"
      ]);

      const expectedSelector =
        mintInterface.getFunction("mint")!.selector;

      if (
        transaction.input.slice(0, 10).toLowerCase() !==
        expectedSelector.toLowerCase()
      ) {
        throw new Error(
          "La transaction n'appelle pas la fonction Mint attendue."
        );
      }

      const calldata = transaction.input.slice(10);
                if (calldata.length !== 192) {
        throw new Error(
          "Longueur des paramètres Mint invalide."
        );
                }

      if (calldata.length < 192) {
        throw new Error("Calldata Mint incomplet.");
      }

      const recipientWord = calldata.slice(0, 64);
      const amountWord = calldata.slice(64, 128);
      const allocationWord = calldata.slice(128, 192);

      const decodedRecipient =
        "0x" + recipientWord.slice(-40);

      const decodedAmount = BigInt("0x" + amountWord);

      if (
        decodedRecipient.toLowerCase() !==
          recipientAddress.toLowerCase() ||
        decodedAmount !== amountRaw
      ) {
        throw new Error(
          "Les paramètres Mint ne correspondent pas à l'événement."
        );
      }

      const allocationHex = allocationWord.replace(/(00)+$/, "");

      const allocation = new TextDecoder().decode(
        Uint8Array.from(
          allocationHex.match(/.{2}/g) || [],
          byte => parseInt(byte, 16)
        )
      );

      const gasUsed = BigInt(receipt.gasUsed);
      const gasPrice = BigInt(receipt.effectiveGasPrice);
      const transactionFee = gasUsed * gasPrice;
      const status = hexNumber(receipt.status);
      const confirmations = Math.max(0, latestBlock - blockNumber + 1);

      events.push({
        chain_id: chainId,
        token_symbol: symbol,
        token_address: tokenAddress,
        transaction_hash: log.transactionHash,
        event_index: eventIndex,
        block_number: blockNumber,
        block_hash: log.blockHash,
        minter_address: transaction.from.toLowerCase(),
        recipient_address: recipientAddress,
        amount_raw: amountRaw.toString(),
        amount_formatted: formatAmount(amountRaw, decimals),
        block_timestamp: new Date(
          hexNumber(block.timestamp) * 1000
        ).toISOString(),
        allocation,
        gas_used: gasUsed.toString(),
        gas_price_wei: gasPrice.toString(),
        transaction_fee_wei: transactionFee.toString(),
        fee_currency: "HYPE",
        confirmations,
        transaction_status: status === 1 ? "success" : "failed",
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
        chain_id: chainId,
        token_address: tokenAddress,
        last_scanned_block: endBlock,
        updated_at: new Date().toISOString(),
      }, {
        onConflict: "chain_id,token_address",
      });

    if (cursorError) throw cursorError;

    return json({
      success: true,
      chain_id: chainId,
      token_address: tokenAddress,
      scanned_from: startBlock,
      scanned_to: endBlock,
      mint_events_detected: events.length,
      token_symbol: symbol,
    });
  } catch (error) {
    console.error("[mint-scanner]", error);

    return json({
      error: error instanceof Error
        ? error.message
        : "Erreur pendant le scan des mints.",
    }, 500);
  }
});
      
