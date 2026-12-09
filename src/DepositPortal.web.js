
import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

export default function DepositPortal({
  address,
  isConnected,
  activeNetwork,
  networks = [],
  onSelectNetwork,
}) {
  const [deposits, setDeposits] = useState([]);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [scanDetails, setScanDetails] = useState(null);

  const chainId = Number(activeNetwork?.id || activeNetwork?.chainId);

  const explorerUrl =
    activeNetwork?.blockExplorers?.default?.url ||
    activeNetwork?.explorerUrl ||
    "";

  const loadDeposits = useCallback(async () => {
    if (!isConnected || !address || !chainId) {
      setDeposits([]);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const { data, error: queryError } = await supabase
        .from("wallet_deposits")
        .select(
          "id, wallet_address, chain_id, transaction_hash, block_number, from_address, to_address, asset_type, token_symbol, amount_raw, token_decimals, confirmations, status, block_timestamp, created_at"
        )
        .eq("wallet_address", address.toLowerCase())
        .eq("chain_id", chainId)
        .order("created_at", { ascending: false })
        .limit(50);

      if (queryError) throw queryError;
      setDeposits(data || []);
    } catch (err) {
      setError(
        "Impossible de charger les dépôts : " +
          (err.message || "erreur inconnue")
      );
    } finally {
      setLoading(false);
    }
  }, [address, chainId, isConnected]);

  useEffect(() => {
    loadDeposits();
  }, [loadDeposits]);

  const scanDeposits = async () => {
    if (!isConnected || !address || !chainId) {
      setError("Connecte ton portefeuille et sélectionne un réseau.");
      return;
    }

    setScanning(true);
    setError("");
    setMessage("");

    try {
      const { data, error: functionError } =
        await supabase.functions.invoke("scan-wallet-deposits", {
          body: {
            wallet_address: address,
            chain_id: chainId,
          },
        });

      if (functionError) {
  let detail = functionError.message || "Erreur de la fonction.";

  if (functionError.context && typeof functionError.context.json === "function") {
    try {
      const payload = await functionError.context.json();
      detail = payload?.error || payload?.message || detail;
    } catch {}
  }

  throw new Error(detail);
}

if (data?.error) throw new Error(data.error);
      setScanDetails(data);

      setMessage(
        data?.message ||
          "Analyse terminée. Actualisation de l'historique..."
      );

      await loadDeposits();
    } catch (err) {
      setError(
        "Échec de l'analyse : " +
          (err.message || "erreur inconnue")
      );
    } finally {
      setScanning(false);
    }
  };

  const copyAddress = async () => {
    if (!address) return;

    try {
      await navigator.clipboard.writeText(address);
      setMessage("Adresse copiée.");
      setError("");
    } catch {
      setError("Impossible de copier l'adresse sur cet appareil.");
    }
  };

  const formatAmount = (deposit) => {
    try {
      const raw = BigInt(deposit.amount_raw || "0");
      const decimals = Number(deposit.token_decimals ?? 18);
      const divisor = 10n ** BigInt(decimals);
      const whole = raw / divisor;
      const fraction = raw % divisor;

      const fractionText = fraction
        .toString()
        .padStart(decimals, "0")
        .slice(0, 6)
        .replace(/0+$/, "");

      return fractionText
        ? `${whole.toString()}.${fractionText}`
        : whole.toString();
    } catch {
      return "Montant indisponible";
    }
  };

  const shortHash = (hash) =>
    hash ? `${hash.slice(0, 10)}...${hash.slice(-8)}` : "Non disponible";

  const formatDate = (date) =>
    date ? new Date(date).toLocaleString("fr-FR") : "Date inconnue";

  return (
    <div style={styles.container}>
      <h2 style={styles.title}>HYPERNOVA</h2>
      <p style={styles.subtitle}>
        MULTICHAIN · NON-CUSTODIAL · TESTNET
      </p>

      <section style={styles.card}>
        <h3 style={styles.heading}>RECEVOIR DES CRYPTOMONNAIES</h3>
        <p style={styles.description}>
          Choisis le réseau utilisé pour ton dépôt.
        </p>

        <select
          style={styles.select}
          value={chainId || ""}
          onChange={(event) => {
            const selected = networks.find(
              (network) =>
                Number(network.id || network.chainId) ===
                Number(event.target.value)
            );

            if (selected && onSelectNetwork) {
              onSelectNetwork(Number(selected.id || selected.chainId));
            }
          }}
        >
          {networks.map((network) => (
            <option
              key={network.id || network.chainId}
              value={network.id || network.chainId}
            >
              {network.name || network.chainName || "Réseau"} (
              {network.id || network.chainId})
            </option>
          ))}
        </select>

        <h4 style={styles.label}>ADRESSE DE RÉCEPTION</h4>
        <div style={styles.addressBox}>
          <span style={styles.address}>
            {address || "Connecte ton portefeuille"}
          </span>
        </div>

        <button
          style={styles.secondaryButton}
          onClick={copyAddress}
          disabled={!address}
        >
          COPIER L'ADRESSE
        </button>

        <p style={styles.warning}>
          Vérifie toujours le réseau avant d'envoyer des fonds.
          N'envoie que des actifs compatibles avec le réseau sélectionné.
        </p>
      </section>

      <section style={styles.card}>
        <h3 style={styles.heading}>SUIVI AUTOMATIQUE DES DÉPÔTS</h3>
        <p style={styles.description}>
          Lance une analyse du réseau sélectionné pour rechercher
          les transactions entrantes de ton portefeuille.
        </p>

        <button
          style={styles.primaryButton}
          onClick={scanDeposits}
          disabled={!isConnected || scanning || !chainId}
        >
          {scanning ? "ANALYSE EN COURS..." : "ANALYSER MES DÉPÔTS"}
        </button>

        {message ? <p style={styles.success}>{message}</p> : null}
        {error ? <p style={styles.error}>{error}</p> : null}
          {scanDetails ? (
  <div style={styles.detail}>
    <p>Réseau : {scanDetails.chain_id}</p>
    <p>Début du scan : {scanDetails.scanned_from}</p>
    <p>Fin du scan : {scanDetails.scanned_to}</p>
    <p>Dépôts détectés : {scanDetails.deposits_detected}</p>
  </div>
) : null}
      </section>

      <section style={styles.card}>
        <div style={styles.historyHeader}>
          <h3 style={styles.heading}>HISTORIQUE DES DÉPÔTS</h3>
          <button
            style={styles.refreshButton}
            onClick={loadDeposits}
            disabled={loading}
          >
            {loading ? "..." : "ACTUALISER"}
          </button>
        </div>

        {!isConnected ? (
          <p style={styles.description}>
            Connecte ton portefeuille pour consulter tes dépôts.
          </p>
        ) : loading ? (
          <p style={styles.description}>Chargement des dépôts...</p>
        ) : deposits.length === 0 ? (
          <p style={styles.description}>
            Aucun dépôt enregistré sur ce réseau pour le moment.
          </p>
        ) : (
          deposits.map((deposit) => (
            <div key={deposit.id} style={styles.depositItem}>
              <div style={styles.depositTop}>
                <strong>
                  {formatAmount(deposit)} {deposit.token_symbol}
                </strong>
                <span
                  style={{
                    ...styles.status,
                    color:
                      deposit.status === "confirmed"
                        ? "#22c55e"
                        : "#f59e0b",
                  }}
                >
                  {deposit.status === "confirmed"
                    ? "CONFIRMÉ"
                    : "EN ATTENTE"}
                </span>
              </div>

              <p style={styles.detail}>
                Transaction : {shortHash(deposit.transaction_hash)}
              </p>
              <p style={styles.detail}>
                Bloc : {deposit.block_number}
              </p>
              <p style={styles.detail}>
                Confirmations : {deposit.confirmations ?? 0}
              </p>
              <p style={styles.detail}>
                Date : {formatDate(
                  deposit.block_timestamp || deposit.created_at
                )}
              </p>

              {explorerUrl && deposit.transaction_hash ? (
                <a
                  href={`${explorerUrl.replace(/\/$/, "")}/tx/${deposit.transaction_hash}`}
                  target="_blank"
                  rel="noreferrer"
                  style={styles.link}
                >
                  VOIR LA TRANSACTION
                </a>
              ) : null}
            </div>
          ))
        )}
      </section>
    </div>
  );
}

const styles = {
  container: {
    width: "100%",
    maxWidth: 760,
    margin: "0 auto",
    padding: 16,
    color: "#ffffff",
    boxSizing: "border-box",
  },
  title: {
    fontSize: 28,
    fontWeight: 900,
    letterSpacing: 3,
    marginBottom: 4,
  },
  subtitle: {
    color: "#8b9bb4",
    fontSize: 11,
    letterSpacing: 2,
    marginBottom: 22,
  },
  card: {
    background: "#111827",
    border: "1px solid #263449",
    borderRadius: 14,
    padding: 18,
    marginBottom: 16,
  },
  heading: {
    fontSize: 15,
    fontWeight: 800,
    marginTop: 0,
    marginBottom: 12,
  },
  description: {
    color: "#aab7ca",
    fontSize: 13,
    lineHeight: 1.6,
  },
  select: {
    width: "100%",
    padding: 13,
    marginTop: 8,
    marginBottom: 18,
    color: "#ffffff",
    background: "#1e293b",
    border: "1px solid #40516b",
    borderRadius: 8,
    fontSize: 14,
  },
  label: {
    fontSize: 11,
    color: "#9aabc2",
    letterSpacing: 1,
  },
  addressBox: {
    background: "#080f1c",
    border: "1px solid #34445d",
    padding: 12,
    borderRadius: 8,
    overflowWrap: "anywhere",
  },
  address: {
    fontSize: 13,
    color: "#dbeafe",
  },
  primaryButton: {
    width: "100%",
    padding: 15,
    background: "#2563eb",
    color: "#ffffff",
    border: 0,
    borderRadius: 9,
    fontWeight: 800,
    fontSize: 13,
    cursor: "pointer",
    marginTop: 12,
  },
  secondaryButton: {
    width: "100%",
    padding: 12,
    marginTop: 10,
    background: "#1e293b",
    color: "#ffffff",
    border: "1px solid #40516b",
    borderRadius: 8,
    fontWeight: 700,
    cursor: "pointer",
  },
  warning: {
    color: "#fbbf24",
    fontSize: 12,
    lineHeight: 1.6,
    marginTop: 16,
  },
  success: {
    color: "#4ade80",
    fontSize: 13,
    marginTop: 12,
  },
  error: {
    color: "#f87171",
    fontSize: 13,
    marginTop: 12,
    overflowWrap: "anywhere",
  },
  historyHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  refreshButton: {
    padding: "8px 10px",
    background: "#1e293b",
    color: "#ffffff",
    border: "1px solid #40516b",
    borderRadius: 7,
    fontSize: 10,
    fontWeight: 700,
    cursor: "pointer",
  },
  depositItem: {
    padding: 13,
    marginTop: 12,
    background: "#080f1c",
    border: "1px solid #263449",
    borderRadius: 9,
  },
  depositTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
    marginBottom: 10,
  },
  status: {
    fontSize: 10,
    fontWeight: 800,
  },
  detail: {
    color: "#aab7ca",
    fontSize: 12,
    overflowWrap: "anywhere",
  },
  link: {
    display: "inline-block",
    color: "#60a5fa",
    fontSize: 11,
    fontWeight: 800,
    marginTop: 8,
    textDecoration: "none",
  },
};
            
