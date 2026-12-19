
import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
  StyleSheet
} from "react-native";
import { formatUnits } from "ethers";
import { supabase } from "./supabase";
import TokenIcon from "./TokenIcon";

export default function TransactionHistory({
  address,
  isConnected,
  networks = []
}) {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadHistory = useCallback(async () => {
    if (!isConnected || !address) {
      setTransactions([]);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError) throw authError;

      const userId = authData?.user?.id;
      if (!userId) {
        throw new Error("Profil HYPERNOVA non synchronisé.");
      }

      const walletAddress = address.toLowerCase();

      const [activityResult, depositsResult, withdrawalsResult, mintEventsResult] =
  await Promise.all([
    supabase
      .from("wallet_activity")
      .select("*")
      .eq("wallet_address", walletAddress)
      .order("created_at", { ascending: false })
      .limit(100),

    supabase
      .from("wallet_deposits")
      .select("*")
      .eq("wallet_address", walletAddress)
      .order("created_at", { ascending: false })
      .limit(100),

    supabase
      .from("withdrawal_history")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),

    supabase
      .from("hypernova_mint_events")
      .select("*")
      .eq("chain_id", 998)
      .or(
        `minter_address.eq.${walletAddress},recipient_address.eq.${walletAddress}`
      )
      .order("block_timestamp", { ascending: false })
      .limit(100)
  ]);

if (activityResult.error) throw activityResult.error;
if (depositsResult.error) throw depositsResult.error;
if (withdrawalsResult.error) throw withdrawalsResult.error;
if (mintEventsResult.error) throw mintEventsResult.error;

const activityRows = activityResult.data || [];
const mintRows = mintEventsResult.data || [];

const mintHashes = new Set(
  mintRows.map(item =>
    String(item.transaction_hash).toLowerCase()
  )
);

      const activityKeys = new Set(
  activityRows.map(item =>
    `${String(item.transaction_hash).toLowerCase()}:${item.direction}`
  )
);

      const formatAmount = (raw, decimals) => {
        try {
          return formatUnits(
            BigInt(raw || "0"),
            Number(decimals ?? 18)
          );
        } catch (_) {
          return raw || "0";
        }
      };

      const getNetworkName = chainId =>
        networks.find(n => Number(n.id) === Number(chainId))?.name ||
        `Réseau ${chainId}`;

      // Activités Alchemy : entrées ET sorties.
      const activityTransactions = activityRows
  .filter(item =>
    !mintHashes.has(String(item.transaction_hash).toLowerCase())
  )
  .map(item => ({
        id: `activity-${item.id}`,
        direction: item.direction === "incoming" ? "Entrée" : "Sortie",
        amount: formatAmount(item.amount_raw, item.token_decimals),
        symbol: item.token_symbol || "",
        network: getNetworkName(item.chain_id),
        chainId: item.chain_id,
        date: item.block_timestamp || item.created_at,
        status: item.status || "détectée",
        from: item.from_address || "",
        to: item.to_address || "",
        hash: item.transaction_hash,
        blockNumber: item.block_number ?? null,
        blockHash: item.block_hash || "",
        confirmations: item.confirmations ?? null
      }));

      // Anciens dépôts : conservés pour l'historique antérieur à Alchemy.
      const legacyIncoming = (depositsResult.data || [])
        .filter(item =>
          !activityKeys.has(
            `${String(item.transaction_hash).toLowerCase()}:incoming`
          )
        )
        .map(item => ({
          id: `deposit-${item.id || item.transaction_hash}`,
          direction: "Entrée",
          amount: formatAmount(item.amount_raw, item.token_decimals),
          symbol: item.token_symbol || "",
          network: getNetworkName(item.chain_id),
          chainId: item.chain_id,
          date: item.block_timestamp || item.created_at,
          status: item.status || "détecté",
          from: item.from_address || "",
          to: item.to_address || walletAddress,
          hash: item.transaction_hash,
          blockNumber: item.block_number ?? null,
          blockHash: item.block_hash || "",
          confirmations: item.confirmations ?? null
        }));

      // Anciens retraits : évite les doublons avec les sorties Alchemy.
      const legacyOutgoing = (withdrawalsResult.data || [])
        .filter(item =>
          !activityKeys.has(
            `${String(item.transaction_hash).toLowerCase()}:outgoing`
          )
        )
        .map(item => ({
          id: `withdrawal-${item.id || item.transaction_hash}`,
          direction: "Sortie",
          amount: item.amount || "0",
          symbol: item.token_symbol || "",
          network: item.network_name || getNetworkName(item.chain_id),
          chainId: item.chain_id,
          date: item.created_at,
          status: item.status || "confirmée",
          from: item.wallet_address || walletAddress,
          to: item.destination_address || "",
          hash: item.transaction_hash,
          blockNumber: item.block_number ?? null,
          blockHash: item.block_hash || "",
          confirmations: item.confirmations ?? null
        }));
      const mintTransactions = mintRows.map(item => {
  const isMinter =
    String(item.minter_address || "").toLowerCase() === walletAddress;

  const isRecipient =
    String(item.recipient_address || "").toLowerCase() === walletAddress;

  return {
    id: `mint-${item.chain_id}-${item.transaction_hash}-${item.event_index}`,
    direction: isMinter && isRecipient
      ? "Mint effectué / reçu"
      : isRecipient
        ? "Mint reçu"
        : "Mint effectué",
    amount: item.amount_formatted || formatAmount(
      item.amount_raw,
      item.token_decimals ?? 18
    ),
    symbol: item.token_symbol || "",
    network: getNetworkName(item.chain_id),
    chainId: item.chain_id,
    date: item.block_timestamp || item.created_at,
    status: item.transaction_status || "confirmé",
    from: item.minter_address || "",
    to: item.recipient_address || "",
    hash: item.transaction_hash,
    blockNumber: item.block_number ?? null,
    blockHash: item.block_hash || "",
    confirmations: item.confirmations ?? null,
    allocation: item.allocation || "",
    gasUsed: item.gas_used || "",
    gasPriceWei: item.gas_price_wei || "",
    transactionFeeWei: item.transaction_fee_wei || "",
    feeCurrency: item.fee_currency || ""
  };
});

      const combined = [
  ...mintTransactions,
  ...activityTransactions,
  ...legacyIncoming,
  ...legacyOutgoing
].sort(
        (a, b) =>
          new Date(b.date || 0).getTime() -
          new Date(a.date || 0).getTime()
      );

      setTransactions(combined);
    } catch (err) {
      setError(err.message || "Impossible de charger l'historique.");
    } finally {
      setLoading(false);
    }
  }, [address, isConnected, networks]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const openTransaction = item => {
    const network = networks.find(
      n => Number(n.id) === Number(item.chainId)
    );
    const explorer = network?.blockExplorers?.default?.url;

    if (explorer && item.hash) {
      Linking.openURL(
        `${explorer.replace(/\/$/, "")}/tx/${item.hash}`
      );
    }
  };

  if (!isConnected) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>HISTORIQUE</Text>
        <Text style={styles.text}>
          Connecte ton portefeuille pour consulter tes transactions.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>HISTORIQUE DES TRANSACTIONS</Text>
      <Text style={styles.subtitle}>
        Entrées et sorties · Tous les réseaux testnet
      </Text>

      <TouchableOpacity
        style={styles.refresh}
        onPress={loadHistory}
        disabled={loading}
      >
        <Text style={styles.refreshText}>ACTUALISER</Text>
      </TouchableOpacity>

      {loading ? <ActivityIndicator color="#00D5FF" /> : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {!loading && !error && transactions.length === 0 ? (
        <Text style={styles.text}>
          Aucune transaction enregistrée pour le moment.
        </Text>
      ) : null}

      <ScrollView>
        {transactions.map(item => (
          <View key={item.id} style={styles.card}>
            <View style={styles.header}>
              <Text
                style={[
                  styles.direction,
                  item.direction === "Entrée" ||
item.direction.startsWith("Mint reçu") ||
item.direction === "Mint effectué / reçu"
  ? styles.incoming
  : styles.outgoing
                ]}
              >
                {item.direction}
              </Text>
              <Text style={styles.status}>{item.status}</Text>
            </View>

            <View style={styles.amountRow}>
              <TokenIcon
                symbol={item.symbol}
                chainId={item.chainId}
                size={28}
              />
              <Text style={styles.amount}>
                {item.amount} {item.symbol}
              </Text>
            </View>

            <Text style={styles.text}>{item.network}</Text>

            <Text style={styles.small}>
              {item.date
                ? new Date(item.date).toLocaleString()
                : "Date indisponible"}
            </Text>

            <Text style={styles.small}>
              Expéditeur : {item.from || "Indisponible"}
            </Text>

            <Text style={styles.small}>
              Destinataire : {item.to || "Indisponible"}
            </Text>

            <Text style={styles.small} selectable>
              Hash complet : {item.hash || "Indisponible"}
            </Text>

            <Text style={styles.small}>
              Bloc : {item.blockNumber ?? "Indisponible"}
            </Text>

            <Text style={styles.small}>
              Confirmations : {item.confirmations ?? "Indisponibles"}
            </Text>

            {item.blockHash ? (
              <Text style={styles.small} selectable>
                Hash du bloc : {item.blockHash}
              </Text>
            ) : null}
              {item.allocation ? (
  <Text style={styles.small}>
    Allocation : {item.allocation}
  </Text>
) : null}

{item.gasUsed ? (
  <Text style={styles.small}>
    Gas utilisé : {item.gasUsed}
  </Text>
) : null}

{item.gasPriceWei ? (
  <Text style={styles.small}>
    Prix du gas : {item.gasPriceWei} wei
  </Text>
) : null}

{item.transactionFeeWei ? (
  <Text style={styles.small}>
    Frais : {item.transactionFeeWei} wei {item.feeCurrency}
  </Text>
) : null}

            {item.hash ? (
              <TouchableOpacity onPress={() => openTransaction(item)}>
                <Text style={styles.link}>
                  Voir la transaction sur l'explorateur
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#07111F",
    padding: 16,
    borderRadius: 14,
    marginVertical: 10
  },
  title: {
    color: "#00D5FF",
    fontSize: 18,
    fontWeight: "bold",
    marginBottom: 8
  },
  subtitle: {
    color: "#A8B8CC",
    fontSize: 12,
    marginBottom: 12
  },
  refresh: {
    backgroundColor: "#102B40",
    padding: 12,
    borderRadius: 8,
    marginBottom: 14
  },
  refreshText: {
    color: "#00D5FF",
    textAlign: "center",
    fontWeight: "bold"
  },
  card: {
    backgroundColor: "#0D1C2D",
    borderWidth: 1,
    borderColor: "#20364D",
    borderRadius: 10,
    padding: 13,
    marginBottom: 10
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between"
  },
  direction: {
    fontWeight: "bold",
    fontSize: 14
  },
  incoming: {
    color: "#36D69A"
  },
  outgoing: {
    color: "#FFB45C"
  },
  status: {
    color: "#A8B8CC",
    fontSize: 12
  },
  amountRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  amount: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "bold",
    marginVertical: 8
  },
  text: {
    color: "#D6E2F0",
    marginVertical: 5
  },
  small: {
    color: "#91A4BA",
    fontSize: 11,
    marginTop: 5
  },
  link: {
    color: "#00D5FF",
    marginTop: 12,
    fontWeight: "bold"
  },
  error: {
    color: "#FF7777",
    marginVertical: 10
  }
});
