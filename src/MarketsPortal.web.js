
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";
import { getTokens } from "./tokenRegistry";
import TokenIcon from "./TokenIcon";
import { subscribeUniswapV4Swaps } from "./uniswapV4Live";
import Svg, { Line, Rect } from "react-native-svg";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet
} from "react-native";

export default function MarketsPortal({
  networks = [],
  activeNetwork,
  onSelectNetwork
}) {
    const [section, setSection] = useState("Overview");
  const [query, setQuery] = useState("");
  const [networkFilter, setNetworkFilter] = useState("Tous");
  const [marketPools, setMarketPools] = useState([]);
  const [marketLoading, setMarketLoading] = useState(true);
  const [marketError, setMarketError] = useState("");
  const [selectedPool, setSelectedPool] = useState(null);
const [chartData, setChartData] = useState([]);
const [chartLoading, setChartLoading] = useState(false);
const [chartError, setChartError] = useState("");
  const [chartTimeframe, setChartTimeframe] = useState("1H");
  const [liveStatus, setLiveStatus] = useState("Déconnecté");
const [lastLiveSwap, setLastLiveSwap] = useState(null);
const [liveSwapCount, setLiveSwapCount] = useState(0);

  
const loadPoolChart = useCallback(async (pool, timeframe = chartTimeframe) => {
    if (!pool) return;

  const intervalConfig = {
    "1M": { timeframe: "minute", aggregate: 1, limit: 60 },
    "5M": { timeframe: "minute", aggregate: 5, limit: 60 },
    "15M": { timeframe: "minute", aggregate: 15, limit: 64 },
    "1H": { timeframe: "hour", aggregate: 1, limit: 24 },
    "4H": { timeframe: "hour", aggregate: 4, limit: 42 },
    "1J": { timeframe: "day", aggregate: 1, limit: 30 },
  };

  const interval = intervalConfig[timeframe] || intervalConfig["1H"];

  setSelectedPool(pool);
  setChartLoading(true);
  setChartError("");

  try {
    const url =
      `https://api.geckoterminal.com/api/v2/networks/${pool.network_slug}/pools/${pool.pool_address}/ohlcv/${interval.timeframe}?aggregate=${interval.aggregate}&limit=${interval.limit}&currency=usd`;

    const response = await fetch(url, {
      headers: {
        Accept: "application/json;version=20230203",
      },
    });

    if (!response.ok) {
      throw new Error(`Erreur API : HTTP ${response.status}`);
    }

    const result = await response.json();
    const candles = result.data?.attributes?.ohlcv_list || [];

    if (candles.length === 0) {
      throw new Error("Aucun historique disponible pour cet intervalle.");
    }

    setChartData([...candles].reverse());
  } catch (error) {
    setChartError(error.message || "Impossible de charger le graphique.");
  } finally {
    setChartLoading(false);
  }
}, [chartTimeframe]);
  useEffect(() => {
    let mounted = true;

    const loadMarketPools = async () => {
      const { data, error } = await supabase
        .from("market_pools")
        .select("*")
        .order("volume_24h_usd", { ascending: false })
        .limit(100);

      if (!mounted) return;

      if (error) {
        setMarketError(error.message);
      } else {
        setMarketPools(data || []);
        setMarketError("");
      }

      setMarketLoading(false);
    };

    loadMarketPools();

    const refreshTimer = setInterval(loadMarketPools, 60000);

    return () => {
      mounted = false;
      clearInterval(refreshTimer);
    };
  }, []);

      useEffect(() => {
    if (!selectedPool) {
      setLiveStatus("Déconnecté");
      return;
    }

    const dexId =
      selectedPool.raw_data?.relationships?.dex?.data?.id || "";

    const isUniswapV4 = /uniswap[-_]?v4/i.test(dexId);

    if (selectedPool.network_slug !== "eth" || !isUniswapV4) {
      setLiveStatus("Pool non compatible V4");
      setLastLiveSwap(null);
      setLiveSwapCount(0);
      return;
    }

    setLiveStatus("Connexion en cours...");
    setLastLiveSwap(null);
    setLiveSwapCount(0);

    const unsubscribe = subscribeUniswapV4Swaps(
      selectedPool.pool_address,
      {
        onConnected: () => {
          setLiveStatus("Connecté");
        },
        
onSwap: async (swap) => {
  setLastLiveSwap(swap);
  setLiveSwapCount(count => count + 1);

  try {
    const metadata = selectedPool.raw_data?.token_metadata;
    const base = metadata?.base;
    const quote = metadata?.quote;

    const baseAddress = base?.address?.toLowerCase();
    const quoteAddress = quote?.address?.toLowerCase();
    const ethAddress = "0x0000000000000000000000000000000000000000";

    if (!baseAddress || !quoteAddress) return;
    if (baseAddress !== ethAddress && quoteAddress !== ethAddress) return;

    const now = Date.now();

    if (!window.__hypernovaEthUsdCache ||
        now - window.__hypernovaEthUsdCache.time > 60000) {
      const response = await fetch(
        "https://api.geckoterminal.com/api/v2/simple/networks/eth/token_price/0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
        { headers: { Accept: "application/json;version=20230203" } }
      );

      if (!response.ok) throw new Error("Référence ETH/USD indisponible");

      const result = await response.json();
      const price = Number(
        result.data?.attributes?.token_prices?.[
          "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2"
        ]
      );

      if (!Number.isFinite(price) || price <= 0) {
        throw new Error("Prix ETH/USD invalide");
      }

      window.__hypernovaEthUsdCache = { price, time: now };
    }

    const ethUsd = window.__hypernovaEthUsdCache.price;

    const token0 = baseAddress < quoteAddress ? base : quote;
    const token1 = baseAddress < quoteAddress ? quote : base;

    const sqrtPrice = Number(swap.sqrtPriceX96) / (2 ** 96);
    const token1PerToken0 =
      sqrtPrice * sqrtPrice *
      Math.pow(10, Number(token0.decimals ?? 18) -
                   Number(token1.decimals ?? 18));

    if (!Number.isFinite(token1PerToken0) || token1PerToken0 <= 0) return;

    let priceUsd;


if (token0.address?.toLowerCase() === ethAddress) {
  priceUsd = ethUsd / token1PerToken0;
} else if (token1.address?.toLowerCase() === ethAddress) {
  priceUsd = ethUsd * token1PerToken0;
} else {
  return;
}
    

    if (!Number.isFinite(priceUsd) || priceUsd <= 0) return;

    const timeframeSeconds = {
      "1M": 60,
      "5M": 300,
      "15M": 900,
      "1H": 3600,
      "4H": 14400,
      "1J": 86400,
    };

    const seconds = timeframeSeconds[chartTimeframe] || 3600;
    const candleTime = Math.floor(Date.now() / 1000 / seconds) * seconds;

    setChartData(current => {
      if (current.length === 0) {
        return [[candleTime, priceUsd, priceUsd, priceUsd, priceUsd, 0]];
      }

      const updated = [...current];
      const lastIndex = updated.length - 1;
      const last = [...updated[lastIndex]];

      if (Number(last[0]) < candleTime) {
        updated.push([
          candleTime, priceUsd, priceUsd, priceUsd, priceUsd, 0
        ]);
      } else {
        last[2] = Math.max(Number(last[2]), priceUsd);
        last[3] = Math.min(Number(last[3]), priceUsd);
        last[4] = priceUsd;
        updated[lastIndex] = last;
      }

      return updated;
    });
  } catch (error) {
    console.warn("HYPERNOVA live price:", error.message);
  }
},
        
        onError: (message) => {
          setLiveStatus("Erreur : " + message);
        },
        onDisconnected: () => {
          setLiveStatus("Déconnecté");
        }
      }
    );

    return () => {
      unsubscribe();
    };
  }, [selectedPool, chartTimeframe]);
    const visibleNetworks = useMemo(() => {
    return networks.filter(network => {
      const matchesNetwork =
        networkFilter === "Tous" ||
        network.name === networkFilter;

      const search = query.trim().toLowerCase();

      const matchesQuery =
        !search ||
        network.name.toLowerCase().includes(search) ||
        network.nativeCurrency.symbol.toLowerCase().includes(search);

      return matchesNetwork && matchesQuery;
    });
  }, [networks, networkFilter, query]);

  const tabs = ["Overview", "Spot", "Pools", "Futures"];

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={s.content}
    >
      <View style={s.header}>
        <View>
          <Text style={s.eyebrow}>HYPERNOVA EXCHANGE</Text>
          <Text style={s.title}>Market Overview</Text>
          <Text style={s.subtitle}>
            MULTICHAIN DIGITAL ASSET MARKETS
          </Text>
        </View>

        <View style={s.liveBadge}>
          <View style={s.dot} />
          <Text style={s.liveText}>TESTNET</Text>
        </View>
      </View>

      <View style={s.hero}>
        <Text style={s.heroLabel}>CENTRE DE MARCHÉ</Text>
        <Text style={s.heroTitle}>
          Explore les marchés HYPERNOVA
        </Text>
        <Text style={s.heroCopy}>
          Une interface unifiée pour suivre les actifs,
          comparer les réseaux et accéder progressivement
          au trading décentralisé.
        </Text>

        <View style={s.heroMeta}>
          <Text style={s.heroMetaText}>NON-CUSTODIAL</Text>
          <Text style={s.heroMetaText}>EVM MULTICHAIN</Text>
          <Text style={s.heroMetaText}>TESTNET ONLY</Text>
        </View>
      </View>

      <View style={s.statsRow}>
        <View style={s.statCard}>
          <Text style={s.statLabel}>MARCHÉS ACTIFS</Text>
                    <Text style={s.statValue}>{marketPools.length}</Text>
          <Text style={s.statHint}>Flux à connecter</Text>
        </View>

        <View style={s.statCard}>
          <Text style={s.statLabel}>VOLUME 24 H</Text>
                    <Text style={s.statValue}>
            ${marketPools.reduce(
              (total, pool) => total + Number(pool.volume_24h_usd || 0),
              0
            ).toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </Text>
          <Text style={s.statHint}>Données indisponibles</Text>
        </View>

        <View style={[s.statCard, { marginRight: 0 }]}>
          <Text style={s.statLabel}>RÉSEAUX</Text>
          <Text style={s.statValue}>{networks.length}</Text>
          <Text style={s.statHint}>Environnement testnet</Text>
        </View>
      </View>

      <View style={s.sectionTabs}>
        {tabs.map(item => (
          <TouchableOpacity
            key={item}
            onPress={() => setSection(item)}
            style={[
              s.sectionTab,
              section === item && s.sectionTabActive
            ]}
          >
            <Text
              style={[
                s.sectionTabText,
                section === item && s.sectionTabTextActive
              ]}
            >
              {item}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={s.panel}>
        <View style={s.panelHeader}>
          <View style={{ flex: 1 }}>
            <Text style={s.panelTitle}>
              {section === "Overview"
                ? "APERÇU DES RÉSEAUX"
                : section.toUpperCase()}
            </Text>

            <Text style={s.panelSubtitle}>
              {section === "Overview"
                ? "Sélectionne un réseau pour préparer son espace de marché."
                : "Module en préparation — aucune transaction de trading n'est activée."}
            </Text>
          </View>

          <View style={s.statusPill}>
            <Text style={s.statusText}>EN CONFIGURATION</Text>
          </View>
        </View>

        {section === "Overview" ? (
          <>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Rechercher un réseau ou un actif..."
              placeholderTextColor="#71839F"
              style={s.search}
            />

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={s.filters}
            >
              {["Tous", ...networks.map(n => n.name)].map(item => (
                <TouchableOpacity
                  key={item}
                  onPress={() => setNetworkFilter(item)}
                  style={[
                    s.filter,
                    networkFilter === item && s.filterActive
                  ]}
                >
                  <Text
                    style={[
                      s.filterText,
                      networkFilter === item && s.filterTextActive
                    ]}
                  >
                    {item}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {visibleNetworks.map(network => {
              const selected =
                activeNetwork &&
                activeNetwork.id === network.id;

              return (
                <TouchableOpacity
                  key={network.id}
                  onPress={() =>
                    onSelectNetwork &&
                    onSelectNetwork(network.id)
                  }
                  style={[
                    s.networkCard,
                    selected && s.networkCardSelected
                  ]}
                >
                  <TokenIcon
  symbol={network.nativeCurrency.symbol}
  chainId={network.id}
  size={40}
/>

                  <View style={s.networkInfo}>
                    <Text style={s.networkName}>
                      {network.name}
                    </Text>

                    <Text style={s.networkDetail}>
                      Chain ID {network.id} ·{" "}
                      {network.nativeCurrency.symbol} natif
                    </Text>
                  </View>

                  <View style={s.networkRight}>
                    <Text style={s.networkState}>
                      {selected ? "RÉSEAU ACTIF" : "TESTNET"}
                    </Text>
                    <Text style={s.networkArrow}>›</Text>
                  </View>
                </TouchableOpacity>
              );
            })}

            {visibleNetworks.length === 0 ? (
              <Text style={s.empty}>
                Aucun réseau ne correspond à cette recherche.
              </Text>
            ) : null}
<View style={{ marginTop: 16 }}>
  <Text style={s.panelTitle}>TOKENS ENREGISTRÉS</Text>
  {(() => {
    const networkId = Number(activeNetwork?.id || 998);
    const networkKey =
      networkId === 998 ? "hyperevm" :
      networkId === 11155111 ? "ethereum" :
      networkId === 97 ? "bnb" :
      networkId === 80002 ? "polygon" :
      networkId === 421614 ? "arbitrum" : null;

    const tokens = networkKey
  ? getTokens(networkKey)
  : [];

    return tokens.length === 0 ? (
      <Text style={s.empty}>
        Aucun token enregistré sur ce réseau.
      </Text>
    ) : (
      tokens.map((token, index) => (
        <View key={token.address || index} style={s.networkCard}>
  <TokenIcon
    symbol={token.symbol || "TOKEN"}
    chainId={networkId}
    size={36}
  />
  <View style={s.networkInfo}>
            <Text style={s.networkName}>
              {token.symbol || token.name || "Token"}
            </Text>
            <Text style={s.networkDetail}>{token.address}</Text>
          </View>
          <Text style={s.networkState}>
  {token.verified ? "VALIDÉ" : "À VALIDER"}
</Text>
        </View>
      ))
    );
  })()}
</View>
          </>
                ) : section === "Pools" ? (
          <>
            <Text style={s.panelSubtitle}>
              Données publiques externes · Actualisation automatique
            </Text>

            {marketLoading ? (
              <Text style={s.empty}>Chargement des pools...</Text>
            ) : null}

            {marketError ? (
              <Text style={s.empty}>
                Erreur de lecture : {marketError}
              </Text>
            ) : null}

            {!marketLoading && !marketError && marketPools.length === 0 ? (
              <Text style={s.empty}>
                Aucun pool disponible pour le moment.
              </Text>
            ) : null}
{selectedPool && (
  <View style={s.chartCard}>
    <Text style={s.networkName}>
      GRAPHIQUE · {selectedPool.pool_name}
    </Text>
      <View style={{ marginTop: 8, marginBottom: 10 }}>
  <Text style={s.networkDetail}>
    WEBSOCKET : {liveStatus}
  </Text>

  <Text style={s.networkDetail}>
    SWAPS REÇUS : {liveSwapCount}
  </Text>

  {lastLiveSwap && (
    <>
      <Text style={s.networkDetail}>
        Dernier tick : {lastLiveSwap.tick}
      </Text>
      <Text style={s.networkDetail}>
        Transaction : {lastLiveSwap.transactionHash
          ? `${lastLiveSwap.transactionHash.slice(0, 12)}...`
          : "Non disponible"}
      </Text>
    </>
  )}
</View>
 
<View style={{ flexDirection: "row", flexWrap: "wrap", marginVertical: 12 }}>
  {["1M", "5M", "15M", "1H", "4H", "1J"].map(interval => (
    <TouchableOpacity
      key={interval}
      onPress={() => {
        setChartTimeframe(interval);
        loadPoolChart(selectedPool, interval);
      }}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 8,
        marginRight: 6,
        marginBottom: 6,
        borderRadius: 7,
        borderWidth: 1,
        borderColor: chartTimeframe === interval ? "#00BFEA" : "#2B3C56",
        backgroundColor: chartTimeframe === interval ? "#075B91" : "transparent"
      }}
    >
      <Text style={{
        color: chartTimeframe === interval ? "#FFFFFF" : "#9AAAC5",
        fontSize: 11,
        fontWeight: "800"
      }}>
        {interval}
      </Text>
    </TouchableOpacity>
  ))}
</View>


    {chartLoading ? (
      <Text style={s.empty}>Chargement du graphique...</Text>
    ) : null}

    {chartError ? (
      <Text style={s.empty}>{chartError}</Text>
    ) : null}

    {!chartLoading && chartData.length > 0 && (
      <>
        <Text style={s.chartPrice}>
          ${Number(chartData[chartData.length - 1][4]).toFixed(6)}
        </Text>

        <Svg width="100%" height="190" viewBox="0 0 320 190">
          {chartData.map((candle, index) => {
            const values = chartData.map(item => [
              Number(item[2]),
              Number(item[3]),
            ]).flat();

            const max = Math.max(...values);
            const min = Math.min(...values);
            const range = max - min || 1;
            const x = 10 + index * (300 / chartData.length);
            const y = value => 15 + ((max - value) / range) * 150;
            const rising = candle[4] >= candle[1];

            return (
              <React.Fragment key={candle[0]}>
                <Line
                  x1={x + 4}
                  y1={y(candle[2])}
                  x2={x + 4}
                  y2={y(candle[3])}
                  stroke={rising ? "#35D6A0" : "#FF647C"}
                  strokeWidth="1"
                />
                <Rect
                  x={x}
                  y={Math.min(y(candle[1]), y(candle[4]))}
                  width="8"
                  height={Math.max(2, Math.abs(y(candle[1]) - y(candle[4])))}
                  fill={rising ? "#35D6A0" : "#FF647C"}
                />
              </React.Fragment>
            );
          })}
        </Svg>
        <Text style={s.chartCaption}>24 DERNIÈRES HEURES · SOURCE EXTERNE</Text>
      </>
    )}
  </View>
)}

            
{marketPools.map(pool => (
  <TouchableOpacity
    key={pool.id}
    onPress={() => loadPoolChart(pool)}
    style={s.networkCard}
    activeOpacity={0.8}
    >
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
      <TokenIcon symbol={pool.base_token_symbol || "TOKEN"} size={26} />
      <TokenIcon symbol={pool.quote_token_symbol || "TOKEN"} size={26} />
    </View>

    <View style={s.networkInfo}>
      <Text style={s.networkName}>
        {pool.pool_name ||
          `${pool.base_token_symbol || "?"}/${pool.quote_token_symbol || "?"}`}
      </Text>

      <Text style={s.networkDetail}>
        {pool.network_slug.toUpperCase()} · {pool.base_token_symbol || "?"}/{pool.quote_token_symbol || "?"}
      </Text>

      <Text style={s.networkDetail}>
        Prix : {pool.price_usd == null
          ? "—"
          : `$${Number(pool.price_usd).toLocaleString(undefined, { maximumFractionDigits: 8 })}`}
      </Text>

      <Text style={s.networkDetail}>
        Volume 24 h : {pool.volume_24h_usd == null
          ? "—"
          : `$${Number(pool.volume_24h_usd).toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
      </Text>
    </View>

    <View style={s.networkRight}>
      <Text style={s.networkState}>VOIR GRAPHIQUE</Text>
      <Text style={s.networkDetail}>
        Liquidité : {pool.reserve_usd == null
          ? "—"
          : `$${Number(pool.reserve_usd).toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
      </Text>
    </View>
  </TouchableOpacity>
))}
  
          </>
        ) : (
          <View style={s.comingSoon}>
            <Text style={s.comingIcon}>
              {section === "Spot"
                ? "⇄"
                : section === "Pools"
                ? "◈"
                : "↗"}
            </Text>

            <Text style={s.comingTitle}>
              {section} HYPERNOVA
            </Text>

            <Text style={s.comingCopy}>
              {section === "Spot"
                ? "Les paires, les prix, les graphiques et le moteur de swap seront intégrés après validation des sources de marché et des contrats testnet."
                : section === "Pools"
                ? "Les pools de liquidité, réserves, rendements et positions LP seront affichés après déploiement et vérification des contrats."
                : "Les contrats dérivés, la gestion des marges et les contrôles de risque seront étudiés dans une phase ultérieure."}
            </Text>

            <Text style={s.comingStatus}>
              MODULE NON ACTIVÉ · AUCUNE FAUSSE DONNÉE AFFICHÉE
            </Text>
          </View>
        )}
      </View>

      <View style={s.notice}>
        <Text style={s.noticeTitle}>
          INTÉGRITÉ DES DONNÉES
        </Text>

        <Text style={s.noticeCopy}>
          Les prix, volumes, variations et liquidités ne seront
          affichés qu'après connexion à des sources vérifiables.
          Aucun chiffre de marché fictif n'est utilisé.
        </Text>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#050816"
  },
  content: {
    paddingBottom: 24
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16
  },
  eyebrow: {
    color: "#00D5FF",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 2
  },
  title: {
    color: "#FFFFFF",
    fontSize: 25,
    fontWeight: "900",
    marginTop: 5
  },
  subtitle: {
    color: "#8294B2",
    fontSize: 9,
    letterSpacing: 1.5,
    marginTop: 5
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#10283A",
    borderColor: "#17658A",
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 7
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#35D6A0",
    marginRight: 6
  },
  liveText: {
    color: "#7DE8C2",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1
  },
  hero: {
    backgroundColor: "#0C1C35",
    borderColor: "#174B70",
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
    marginBottom: 12
  },
  heroLabel: {
    color: "#00D5FF",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.8
  },
  heroTitle: {
    color: "#FFFFFF",
    fontSize: 21,
    fontWeight: "900",
    marginTop: 9
  },
  heroCopy: {
    color: "#A4B4CD",
    fontSize: 12,
    lineHeight: 19,
    marginTop: 8
  },
  heroMeta: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 15
  },
  heroMetaText: {
    color: "#6DDCF5",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 1,
    marginRight: 13,
    marginTop: 4
  },
  statsRow: {
    flexDirection: "row",
    marginBottom: 14
  },
  statCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "#101B30",
    borderColor: "#203653",
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginRight: 7
  },
  statLabel: {
    color: "#8193B0",
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.6
  },
  statValue: {
    color: "#FFFFFF",
    fontSize: 21,
    fontWeight: "900",
    marginTop: 7
  },
  statHint: {
    color: "#70839F",
    fontSize: 8,
    marginTop: 3
  },
  sectionTabs: {
    flexDirection: "row",
    backgroundColor: "#0B1426",
    borderRadius: 11,
    padding: 4,
    marginBottom: 12
  },
  sectionTab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    borderRadius: 8
  },
  sectionTabActive: {
    backgroundColor: "#075B91"
  },
  sectionTabText: {
    color: "#8294B2",
    fontSize: 10,
    fontWeight: "800"
  },
  sectionTabTextActive: {
    color: "#FFFFFF"
  },
  panel: {
    backgroundColor: "#101B30",
    borderColor: "#203653",
    borderWidth: 1,
    borderRadius: 15,
    padding: 14
  },
  panelHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 13
  },
  panelTitle: {
    color: "#00D5FF",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1
  },
  panelSubtitle: {
    color: "#899BB7",
    fontSize: 10,
    lineHeight: 16,
    marginTop: 5,
    maxWidth: 220
  },
  statusPill: {
    borderColor: "#6C5B2E",
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 7,
    paddingVertical: 5
  },
  statusText: {
    color: "#E8C77A",
    fontSize: 7,
    fontWeight: "900"
  },
  search: {
    backgroundColor: "#071224",
    borderColor: "#263C5B",
    borderWidth: 1,
    borderRadius: 9,
    color: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 11,
    marginBottom: 10
  },
  filters: {
    marginBottom: 9,
    flexGrow: 0
  },
  filter: {
    borderColor: "#2B3C56",
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginRight: 6
  },
  filterActive: {
    backgroundColor: "#075B91",
    borderColor: "#00BFEA"
  },
  filterText: {
    color: "#9AAAC5",
    fontSize: 9,
    fontWeight: "700"
  },
  filterTextActive: {
    color: "#FFFFFF"
  },
  networkCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0A1528",
    borderColor: "#263B59",
    borderWidth: 1,
    borderRadius: 11,
    padding: 11,
    marginTop: 7
  },
  networkCardSelected: {
    borderColor: "#00BFEA",
    backgroundColor: "#0C2440"
  },
  networkIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#153653",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10
  },
  networkIconText: {
    color: "#65DDF5",
    fontSize: 15,
    fontWeight: "900"
  },
    chartCard: {
    backgroundColor: "#071224",
    borderColor: "#00A9D6",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12
  },
  chartPrice: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "900",
    marginTop: 8
  },
  chartCaption: {
    color: "#8193AE",
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.8,
    marginTop: 8
  },
  networkInfo: {
    flex: 1
  },
  networkName: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "800"
  },
  networkDetail: {
    color: "#8193AE",
    fontSize: 9,
    marginTop: 4
  },
  networkRight: {
    alignItems: "flex-end"
  },
  networkState: {
    color: "#5DD7C0",
    fontSize: 7,
    fontWeight: "900",
    letterSpacing: 0.6
  },
  networkArrow: {
    color: "#00D5FF",
    fontSize: 20,
    marginTop: 1
  },
  empty: {
    color: "#9AAAC5",
    fontSize: 11,
    paddingVertical: 18,
    textAlign: "center"
  },
  comingSoon: {
    alignItems: "center",
    paddingVertical: 27,
    paddingHorizontal: 10
  },
  comingIcon: {
    color: "#00D5FF",
    fontSize: 36,
    fontWeight: "300"
  },
  comingTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "900",
    marginTop: 10
  },
  comingCopy: {
    color: "#9AAAC5",
    fontSize: 11,
    lineHeight: 18,
    textAlign: "center",
    marginTop: 8
  },
  comingStatus: {
    color: "#E8C77A",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.7,
    textAlign: "center",
    marginTop: 13
  },
  notice: {
    backgroundColor: "#0C172A",
    borderLeftWidth: 3,
    borderLeftColor: "#00A9D6",
    padding: 12,
    marginTop: 12,
    borderRadius: 8
  },
  noticeTitle: {
    color: "#6DDCF5",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1
  },
  noticeCopy: {
    color: "#91A3BE",
    fontSize: 10,
    lineHeight: 16,
    marginTop: 5
  }
});
        
