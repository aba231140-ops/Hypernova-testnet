
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-market-worker-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const NETWORKS = [
  { slug: "eth", label: "Ethereum" },
  { slug: "bsc", label: "BNB Chain" },
  { slug: "polygon_pos", label: "Polygon" },
  { slug: "arbitrum", label: "Arbitrum" },
];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  if (req.method !== "POST") {
    return reply({ error: "Method not allowed" }, 405);
  }

  const secret = Deno.env.get("MARKET_WORKER_SECRET");

  if (!secret || req.headers.get("x-market-worker-secret") !== secret) {
    return reply({ error: "Unauthorized" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !serviceKey) {
    return reply({ error: "Missing Supabase environment" }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceKey);
  const results = [];

  for (const network of NETWORKS) {
    try {
      const url =
        `https://api.geckoterminal.com/api/v2/networks/${network.slug}/trending_pools?include=base_token,quote_token&duration=24h`;

      const response = await fetch(url, {
        headers: {
          Accept: "application/json;version=20230203",
        },
      });

      if (!response.ok) {
        throw new Error(`GeckoTerminal HTTP ${response.status}`);
      }

      const payload = await response.json();

      const included = new Map(
        (payload.included ?? []).map((item) => [
          item.id,
          item.attributes ?? {},
        ]),
      );

      const rows = (payload.data ?? []).map((pool) => {
        const a = pool.attributes ?? {};

        const baseId = pool.relationships?.base_token?.data?.id;
        const quoteId = pool.relationships?.quote_token?.data?.id;

        const base = included.get(baseId) ?? {};
        const quote = included.get(quoteId) ?? {};

        return {
          network_slug: network.slug,
          pool_address: a.address,
          pool_name: a.name ?? null,
          base_token_symbol: base.symbol ?? null,
          quote_token_symbol: quote.symbol ?? null,
          price_usd: a.base_token_price_usd ?? null,
          volume_24h_usd: a.volume_usd?.h24 ?? null,
          reserve_usd: a.reserve_in_usd ?? null,
          price_change_24h:
            a.price_change_percentage?.h24 ?? null,
          market_cap_usd: a.market_cap_usd ?? null,
          fdv_usd: a.fdv_usd ?? null,
          transactions_24h: a.transactions?.h24 ?? null,
          fetched_at: new Date().toISOString(),
          raw_data: {
  ...pool,
  token_metadata: {
    base,
    quote,
  },
},
        };
      }).filter((row) => row.pool_address);

      if (rows.length > 0) {
        const { error } = await supabase
          .from("market_pools")
          .upsert(rows, {
            onConflict: "network_slug,pool_address",
          });

        if (error) throw error;
      }

      await supabase.from("market_sync_status").upsert({
        network_slug: network.slug,
        status: "success",
        last_sync_at: new Date().toISOString(),
        error_message: null,
      }, {
        onConflict: "network_slug",
      });

      results.push({
        network: network.slug,
        status: "success",
        pools: rows.length,
      });

    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);

      await supabase.from("market_sync_status").upsert({
        network_slug: network.slug,
        status: "error",
        last_sync_at: new Date().toISOString(),
        error_message: message,
      }, {
        onConflict: "network_slug",
      });

      results.push({
        network: network.slug,
        status: "error",
        error: message,
      });
    }

    await new Promise((resolve) => setTimeout(resolve, 1200));
  }

  return reply({
    success: results.every((r) => r.status === "success"),
    results,
  });
});

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      "Content-Type": "application/json",
    },
  });
                                            }
        
