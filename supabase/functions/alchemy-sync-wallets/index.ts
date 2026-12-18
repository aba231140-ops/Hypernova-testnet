
import { createClient } from "jsr:@supabase/supabase-js@2";

const NETWORKS = [
  { chainId: 998, name: "HyperEVM Testnet", secret: "ALCHEMY_WEBHOOK_ID_HYPEREVM_TESTNET" },
  { chainId: 11155111, name: "Ethereum Sepolia", secret: "ALCHEMY_WEBHOOK_ID_ETH_SEPOLIA" },
  { chainId: 97, name: "BNB Testnet", secret: "ALCHEMY_WEBHOOK_ID_BNB_TESTNET" },
  { chainId: 80002, name: "Polygon Amoy", secret: "ALCHEMY_WEBHOOK_ID_POLYGON_AMOY" },
  { chainId: 421614, name: "Arbitrum Sepolia", secret: "ALCHEMY_WEBHOOK_ID_ARB_SEPOLIA" },
];

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return json({ error: "Méthode non autorisée." }, 405);
  }

  try {
    const expected = Deno.env.get("ALCHEMY_WALLET_SYNC_SECRET") || "";
    const supplied = req.headers.get("x-hypernova-sync-secret") || "";

    if (!expected || !safeEqual(expected, supplied)) {
      return json({ error: "Authentification invalide." }, 401);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const alchemyToken = Deno.env.get("ALCHEMY_NOTIFY_AUTH_TOKEN");

    if (!url || !serviceKey || !alchemyToken) {
      throw new Error("Secrets Supabase ou Alchemy manquants.");
    }

    const supabase = createClient(url, serviceKey, {
      auth: { persistSession: false },
    });

    const results = [];

    for (const network of NETWORKS) {
      const webhookId = Deno.env.get(network.secret);

      if (!webhookId) {
        results.push({
          chain_id: network.chainId,
          network: network.name,
          status: "webhook_not_configured",
        });
        continue;
      }

      const addresses = new Set<string>();

      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase
          .from("wallets")
          .select("address")
          .eq("chain_id", network.chainId)
          .range(offset, offset + 999);

        if (error) throw error;

        for (const row of data || []) {
          const address = String(row.address || "").trim().toLowerCase();
          if (/^0x[a-f0-9]{40}$/.test(address)) {
            addresses.add(address);
          }
        }

        if (!data || data.length < 1000) break;
      }

      const all = Array.from(addresses);

      if (all.length > 100000) {
        throw new Error(`${network.name}: limite de 100000 adresses dépassée.`);
      }

      let batches = 0;

      for (let i = 0; i < all.length; i += 500) {
        const response = await fetch(
          "https://dashboard.alchemy.com/api/update-webhook-addresses",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "X-Alchemy-Token": alchemyToken,
            },
            body: JSON.stringify({
              webhook_id: webhookId,
              addresses_to_add: all.slice(i, i + 500),
              addresses_to_remove: [],
            }),
          },
        );

        if (!response.ok) {
          throw new Error(
            `${network.name}: Alchemy HTTP ${response.status}: ${(await response.text()).slice(0, 250)}`,
          );
        }

        batches++;
      }

      results.push({
        chain_id: network.chainId,
        network: network.name,
        status: "synchronized",
        unique_wallet_addresses: all.length,
        batches_sent: batches,
      });
    }

    return json({
      success: results.every((r) => r.status === "synchronized"),
      networks: results,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("alchemy-sync-wallets failed:", message);
    return json({ error: message }, 500);
  }
});

