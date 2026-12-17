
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

      const [depositsResult, withdrawalsResult] = await Promise.all([
        supabase
          .from("wallet_deposits")
          .select("*")
          .eq("wallet_address", address.toLowerCase())
          .order("created_at", { ascending: false })
          .limit(50),

        supabase
          .from("withdrawal_history")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(50)
      ]);

      if (depositsResult.error) throw depositsResult.error;
      if (withdrawalsResult.error) throw withdrawalsResult.error;

      
      const incoming = (depositsResult.data || []).map(item => {
        let amount = item.amount_raw || "0";

        try {
          amount = formatUnits(
            BigInt(item.amount_raw || "0"),
            Number(item.token_decimals ?? 18)
          );
        } catch (_) {}

        return {
          id: `in-${item.id || item.transaction_hash}`,
          direction: "Entrée",
          amount,
          symbol: item.token_symbol || "",
          network: networks.find(
            n => Number(n.id) === Number(item.chain_id)
          )?.name || `Réseau ${item.chain_id}`,
          chainId: item.chain_id,
          date: item.block_timestamp || item.created_at,
          status: item.status || "détecté",
          from: item.from_address || "",
          to: item.to_address || address.toLowerCase(),
          hash: item.transaction_hash,
          blockNumber: item.block_number ?? null,
          blockHash: item.block_hash || "",
          confirmations: item.confirmations ?? null
        };
      });

      const outgoing = (withdrawalsResult.data || []).map(item => ({
        id: `out-${item.id || item.transaction_hash}`,
        direction: "Sortie",
        amount: item.amount,
        symbol: item.token_symbol || "",
        network: item.network_name || `Réseau ${item.chain_id}`,
        chainId: item.chain_id,
        date: item.created_at,
        status: item.status || "confirmée",
        from: item.wallet_address || address,
        to: item.destination_address || "",
        hash: item.transaction_hash,
        blockNumber: item.block_number ?? null,
        blockHash: item.block_hash || "",
        confirmations: item.confirmations ?? null
      }));
      

      const combined = [...incoming, ...outgoing].sort(
        (a, b) => new Date(b.date || 0) - new Date(a.date || 0)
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

  const openTransaction = (item) => {
    const network = networks.find(
      n => Number(n.id) === Number(item.chainId)
    );
    const explorer = network?.blockExplorers?.default?.url;

    if (explorer && item.hash) {
      Linking.openURL(`${explorer.replace(/\/$/, "")}/tx/${item.hash}`);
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
        Dépôts reçus et retraits envoyés · Tous les réseaux testnet
      </Text>

      <TouchableOpacity
        style={styles.refresh}
        onPress={loadHistory}
        disabled={loading}
      >
        <Text style={styles.refreshText}>ACTUALISER</Text>
      </TouchableOpacity>

      {loading ? (
        <ActivityIndicator color="#00D5FF" />
      ) : null}

      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : null}

      {!loading && !error && transactions.length === 0 ? (
        <Text style={styles.text}>
          Aucune transaction enregistrée pour le moment.
        </Text>
      ) : null}

      <ScrollView>
        {transactions.map(item => (
          <View key={item.id} style={styles.card}>
            <View style={styles.header}>
              <Text style={[
                styles.direction,
                item.direction === "Entrée"
                  ? styles.incoming
                  : styles.outgoing
              ]}>
                {item.direction}
              </Text>
              <Text style={styles.status}>{item.status}</Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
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
          
