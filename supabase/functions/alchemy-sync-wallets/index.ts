
import { createClient } from "jsr:@supabase/supabase-js@2";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function safeEqual(a: string, b: string): boolean {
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
    const expectedSecret = Deno.env.get("ALCHEMY_WALLET_SYNC_SECRET");
    const suppliedSecret =
      req.headers.get("x-hypernova-sync-secret") || "";

    if (!expectedSecret || !safeEqual(suppliedSecret, expectedSecret)) {
      return json({ error: "Authentification invalide." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const alchemyToken = Deno.env.get("ALCHEMY_NOTIFY_AUTH_TOKEN");
    const webhookId = Deno.env.get("ALCHEMY_WEBHOOK_ID_ETH_SEPOLIA");

    if (!supabaseUrl || !serviceRoleKey || !alchemyToken || !webhookId) {
      throw new Error("Secrets Supabase ou Alchemy manquants.");
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    // Première intégration : Ethereum Sepolia.
    const chainId = 11155111;
    const pageSize = 1000;
    const addresses = new Set<string>();

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("wallets")
        .select("address")
        .eq("chain_id", chainId)
        .range(offset, offset + pageSize - 1);

      if (error) throw error;

      for (const row of data || []) {
        const address = String(row.address || "").trim().toLowerCase();
        if (/^0x[a-f0-9]{40}$/.test(address)) {
          addresses.add(address);
        }
      }

      if (!data || data.length < pageSize) break;
    }

    const allAddresses = Array.from(addresses);
    let batchesSent = 0;

    for (let i = 0; i < allAddresses.length; i += 500) {
      const batch = allAddresses.slice(i, i + 500);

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
            addresses_to_add: batch,
            addresses_to_remove: [],
          }),
        },
      );

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(
          `Alchemy HTTP ${response.status}: ${detail.slice(0, 300)}`,
        );
      }

      batchesSent++;
    }

    return json({
      success: true,
      chain_id: chainId,
      unique_wallet_addresses: allAddresses.length,
      batches_sent: batchesSent,
      message: "Adresses Sepolia synchronisées avec Alchemy.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("alchemy-sync-wallets failed:", message);
    return json({ error: message }, 500);
  }
});
          
