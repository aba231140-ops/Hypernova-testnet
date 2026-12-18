import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import AdminPortal from "./AdminPortal.web";
import TokenMintForm from "./TokenMintForm.web";
import {
  getTokenRoleStatus,
  getTokenSupplyInfo
} from "./tokenManager";
import { getTokens } from "./tokenRegistry";

const MODULES = [
  { id: "command", icon: "⌘", label: "COMMAND CENTER", desc: "Vue générale" },
  { id: "master", icon: "◈", label: "MASTER CONTROL", desc: "Gestion du système" },
  { id: "tokens", icon: "◉", label: "TOKEN & MINTER CONTROL", desc: "Gestion des tokens et du mint" },
  { id: "security", icon: "⬡", label: "SECURITY CENTER", desc: "Surveillance" },
  { id: "partners", icon: "◇", label: "PARTNERS & PAYMENTS", desc: "Partenaires et revenus" }
];

const TABLES = [
  { key: "users", table: "profiles", label: "Utilisateurs" },
  { key: "wallets", table: "wallets", label: "Wallets" },
  { key: "xp", table: "xp_transactions", label: "Transactions XP" },
  { key: "alerts", table: "security_alerts", label: "Alertes sécurité" },
  { key: "advertisers", table: "advertisers", label: "Annonceurs" },
  { key: "campaigns", table: "partner_campaigns", label: "Campagnes" },
  { key: "payments", table: "partner_payments", label: "Paiements" },
  { key: "mintEvents", table: "hypernova_mint_events", label: "Historique mint" }
];
const ADMIN_ROLE_WALLET = "0x7E9fe04B3317322BB26aEa93E058328304E28508";

const ECOSYSTEM = [
  { icon: "◈", title: "MULTI-WALLET", desc: "Gestion des portefeuilles et réseaux EVM.", status: "MODULE À SUPERVISER" },
  { icon: "⇄", title: "DEX & TRADING", desc: "Swap, Spot, Futures et marchés.", status: "DÉVELOPPEMENT PROGRESSIF" },
  { icon: "⬡", title: "STAKING", desc: "Dépôts, récompenses et retraits.", status: "FEUILLE DE ROUTE" },
  { icon: "✧", title: "XP & MISSIONS", desc: "Progression, missions et récompenses.", status: "SUIVI XP" },
  { icon: "⌕", title: "EXPLORER", desc: "Exploration des réseaux et activités.", status: "MODULE À SUPERVISER" },
  { icon: "◉", title: "HYPERNOVA AI", desc: "Wallet Guardian et analyse de sécurité.", status: "DÉVELOPPEMENT PROGRESSIF" },
  { icon: "▤", title: "PUBLICITÉS", desc: "Partenaires, campagnes et revenus.", status: "GESTION PARTENAIRES" },
  { icon: "⚙", title: "SYSTEM SETTINGS", desc: "Paramètres et configuration générale.", status: "GESTION À DÉVELOPPER" }
];

function Metric({ icon, label, value, detail }) {
  return (
    <div className="hn-metric">
      <div className="hn-metric-top">
        <span className="hn-metric-icon">{icon}</span>
        <span className="hn-live-dot" />
      </div>
      <div className="hn-metric-label">{label}</div>
      <div className="hn-metric-value">{value}</div>
      <div className="hn-metric-detail">{detail}</div>
    </div>
  );
}

function ModuleCard({ item }) {
  return (
    <div className="hn-module">
      <div className="hn-module-icon">{item.icon}</div>
      <div className="hn-module-title">{item.title}</div>
      <div className="hn-module-desc">{item.desc}</div>
      <div className="hn-module-status">{item.status}</div>
    </div>
  );
}

export default function HypernovaControlCenter({
  walletProvider,
  address,
  chainId,
  onSelectNetwork
}) {
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);
  const [active, setActive] = useState("command");
  const [counts, setCounts] = useState({});
  const [securityAlerts, setSecurityAlerts] = useState([]);
const [alertClock, setAlertClock] = useState(Date.now());
const [securityFilter, setSecurityFilter] = useState("ALL");
const [statusFilter, setStatusFilter] = useState("ALL");
  const [walletSearch, setWalletSearch] = useState("");
const [resolvingId, setResolvingId] = useState(null);
  const [selectedAlert, setSelectedAlert] = useState(null);
const [errors, setErrors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState("");
  const [tokenRoleStatus, setTokenRoleStatus] = useState({});
  const [tokenSupplyStatus, setTokenSupplyStatus] = useState({});
  const [mintEvents, setMintEvents] = useState([]);
  const [mintScanBusy, setMintScanBusy] = useState(false);
const [mintScanResults, setMintScanResults] = useState([]);
const [mintScanError, setMintScanError] = useState("");
const [tokenRoleLoading, setTokenRoleLoading] = useState(false);
  const TOKEN_ROLE_SYMBOLS = ["HN-USDT", "HN-ETH", "HNOVA"];
  const scanVerifiedTokens = async () => {
  const tokens = getTokens("hyperevm").filter(
    token =>
      token.verified &&
      Number.isSafeInteger(token.deploymentBlock) &&
      token.deploymentBlock > 0
  );

  if (tokens.length !== 3) {
    setMintScanError("Les trois contrats vérifiés ne sont pas disponibles.");
    return;
  }

  setMintScanBusy(true);
  setMintScanError("");
  setMintScanResults([]);

  const results = [];

  try {
    for (const token of tokens) {
      const { data, error } = await supabase.functions.invoke(
        "mint-scanner",
        {
          body: {
            chain_id: 998,
            token_address: token.address
          }
        }
      );

      if (error) throw new Error(`${token.symbol} : ${error.message}`);

      if (!data || data.error || data.success !== true) {
        throw new Error(
          `${token.symbol} : ${data?.error || "Réponse invalide du scanner."}`
        );
      }

      results.push({ symbol: token.symbol, ...data });
      setMintScanResults([...results]);
    }

    const { data: events, error: eventsError } = await supabase
      .from("hypernova_mint_events")
      .select("id, chain_id, token_symbol, token_address, transaction_hash, event_index, block_number, block_hash, minter_address, recipient_address, amount_raw, amount_formatted, allocation, gas_used, gas_price_wei, transaction_fee_wei, fee_currency, confirmations, transaction_status, block_timestamp, created_at")
      .order("block_number", { ascending: false })
      .limit(20);

    if (eventsError) throw eventsError;

    setMintEvents(events || []);
  } catch (error) {
    setMintScanError(error.message || "Erreur pendant le scan.");
  } finally {
    setMintScanBusy(false);
  }
};
  const checkTokenRoles = useCallback(async () => {
  setTokenRoleLoading(true);

  const nextStatus = {};
  const nextSupply = {};

  try {
    for (const symbol of TOKEN_ROLE_SYMBOLS) {
      const token = getTokens("hyperevm").find(
        item => item.symbol === symbol
      );

      if (!token || !token.verified) {
        nextStatus[symbol] = {
          status: "CONTRAT NON ENREGISTRÉ"
        };
        nextSupply[symbol] = {
          status: "CONTRAT NON VÉRIFIÉ"
        };
        continue;
      }

      try {
        const [roles, supply] = await Promise.all([
          getTokenRoleStatus(
            token.address,
            ADMIN_ROLE_WALLET,
            "hyperevm"
          ),
          getTokenSupplyInfo(
            token.address,
            "hyperevm"
          )
        ]);

        nextStatus[symbol] = {
          status: "VÉRIFIÉ",
          ...roles
        };

        nextSupply[symbol] = {
          status: "VÉRIFIÉ",
          ...supply
        };
      } catch (error) {
        nextStatus[symbol] = {
          status: "ERREUR RPC",
          error: error.message
        };

        nextSupply[symbol] = {
          status: "ERREUR RPC",
          error: error.message
        };
      }
    }

    setTokenRoleStatus(nextStatus);
    setTokenSupplyStatus(nextSupply);
  } finally {
    setTokenRoleLoading(false);
  }
}, []);
  useEffect(() => {
  if (authorized && (active === "master" || active === "tokens")) {
    checkTokenRoles();
  }
}, [authorized, active, checkTokenRoles]);
  useEffect(() => {
  if (!authorized || active !== "tokens") return;

  const loadMintEvents = async () => {
    const { data, error } = await supabase
      .from("hypernova_mint_events")
      .select("id, chain_id, token_symbol, token_address, transaction_hash, event_index, block_number, block_hash, minter_address, recipient_address, amount_raw, amount_formatted, allocation, gas_used, gas_price_wei, transaction_fee_wei, fee_currency, confirmations, transaction_status, block_timestamp, created_at")
      .order("block_number", { ascending: false })
      .limit(20);

    if (error) {
      setErrors(current => [
        ...current,
        "Historique mint : " + error.message
      ]);
      return;
    }

    setMintEvents(data || []);
  };

  loadMintEvents();
}, [authorized, active]);

  const loadControlCenter = useCallback(async () => {
    setLoading(true);
    setErrors([]);

    try {
      const { data: admin, error: adminError } =
        await supabase.rpc("is_hypernova_admin");

      if (adminError) throw adminError;

      if (admin !== true) {
        setAuthorized(false);
        setCounts({});
        return;
      }

      setAuthorized(true);
      const { data: alertsData, error: alertsError } = await supabase
  .from("security_alerts")
  .select("id, wallet_address, chain_id, alert_type, description, severity, status, created_at, resolved_at")
  .neq("alert_type", "network_changed")
  .order("created_at", { ascending: false })
  .limit(20);

setSecurityAlerts(alertsData || []);

      const results = await Promise.all(
        TABLES.map(async item => {
          let countQuery = supabase
  .from(item.table)
  .select("*", { count: "exact", head: true });

if (item.key === "alerts") {
  countQuery = countQuery.neq("alert_type", "network_changed");
}

const { count, error } = await countQuery;

          if (error) {
            return {
              key: item.key,
              value: "—",
              error: item.label + " : " + error.message
            };
          }

          return {
            key: item.key,
            value: count ?? 0
          };
        })
      );

      const nextCounts = {};
      const nextErrors = [];
      if (alertsError) {
  nextErrors.push("Alertes sécurité : " + alertsError.message);
      }

      results.forEach(item => {
        nextCounts[item.key] = item.value;
        if (item.error) nextErrors.push(item.error);
      });

      setCounts(nextCounts);
      setErrors(nextErrors);
      setUpdatedAt(new Date().toLocaleString("fr-FR"));
    } catch (error) {
      setAuthorized(false);
      setErrors([error.message || "Erreur de vérification."]);
    } finally {
      setChecking(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadControlCenter();
  }, [loadControlCenter]);
  useEffect(() => {
  const interval = setInterval(() => {
    setAlertClock(Date.now());
  }, 30 * 1000);

  return () => clearInterval(interval);
}, []);

  const metric = key => counts[key] ?? "—";
  const filteredSecurityAlerts = securityAlerts.filter(alert => {
  const isResolved =
    (alert.status || "ACTIVE").toUpperCase() === "RESOLVED";

  if (isResolved && alert.resolved_at) {
    const resolvedAt = new Date(alert.resolved_at).getTime();
    const tenMinutes = 10 * 60 * 1000;

    if (
      Number.isFinite(resolvedAt) &&
      alertClock - resolvedAt >= tenMinutes
    ) {
      return false;
    }
  }

  const severityMatches =
    securityFilter === "ALL" ||
    (alert.severity || "LOW").toUpperCase() === securityFilter;

  const statusMatches =
  statusFilter === "ALL" ||
  (alert.status || "ACTIVE").toUpperCase() === statusFilter;

const search = walletSearch.trim().toLowerCase();

const walletMatches =
  !search ||
  (alert.wallet_address || "").toLowerCase().includes(search);

return severityMatches && statusMatches && walletMatches;});

const resolveSecurityAlert = async (alertId) => {
  setResolvingId(alertId);
  setErrors([]);

  const { error } = await supabase
    .from("security_alerts")
    .update({ status: "RESOLVED" })
    .eq("id", alertId);

  if (error) {
    setErrors(["Impossible de résoudre cette alerte : " + error.message]);
  } else {
    setSecurityAlerts(current =>
      current.map(alert =>
        alert.id === alertId
          ? { ...alert, status: "RESOLVED" }
          : alert
      )
    );
  }

  setResolvingId(null);
};

const activeModule = MODULES.find(item => item.id === active);

  if (checking) {
    return (
      <main className="hn-page">
        <div className="hn-loading">
          <div className="hn-logo">HYPERNOVA</div>
          <p>INITIALISATION DU CENTRE DE COMMANDE...</p>
        </div>
        <style>{css}</style>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="hn-page">
        <div className="hn-access">
          <div className="hn-logo">HYPERNOVA</div>
          <h2>ACCESS DENIED</h2>
          <p>Accès réservé à l'administrateur autorisé.</p>
          {errors.map((error, index) => (
            <p className="hn-error" key={index}>{error}</p>
          ))}
        </div>
        <style>{css}</style>
      </main>
    );
  }

  return (
    <main className="hn-page">
      <style>{css}</style>

      <header className="hn-topbar">
        <div>
          <div className="hn-logo">HYPERNOVA<span>.</span></div>
          <div className="hn-top-subtitle">ADMINISTRATOR CONTROL SYSTEM</div>
        </div>

        <div className="hn-admin-status">
          <span className="hn-live-dot" />
          ADMIN ONLINE
        </div>
      </header>

      <div className="hn-layout">
        <aside className="hn-sidebar">
          <div className="hn-sidebar-label">NAVIGATION PRINCIPALE</div>

          <nav className="hn-nav">
            {MODULES.map(item => (
              <button
                key={item.id}
                onClick={() => setActive(item.id)}
                className={`hn-nav-item ${active === item.id ? "active" : ""}`}
              >
                <span className="hn-nav-icon">{item.icon}</span>
                <span className="hn-nav-text">
                  <strong>{item.label}</strong>
                  <small>{item.desc}</small>
                </span>
                {active === item.id && (
                  <span className="hn-nav-arrow">›</span>
                )}
              </button>
            ))}
          </nav>

          <div className="hn-sidebar-bottom">
            <div className="hn-sidebar-label">SYSTEM STATUS</div>
            <div className="hn-system-status">
              <span className="hn-live-dot" />
              ADMIN SESSION ACTIVE
            </div>
            <div className="hn-last-update">
              Dernière mise à jour
              <br />
              {updatedAt || "En attente"}
            </div>
          </div>
        </aside>

        <section className="hn-content">
          <div className="hn-heading">
            <div>
              <div className="hn-eyebrow">HYPERNOVA / ADMINISTRATION</div>
              <h1>{activeModule?.label}</h1>
              <p>Centre de supervision et de gestion de l'écosystème HYPERNOVA.</p>
            </div>

            <button
              className="hn-refresh"
              onClick={loadControlCenter}
              disabled={loading}
            >
              {loading ? "ACTUALISATION..." : "↻ ACTUALISER"}
            </button>
          </div>

          {errors.length > 0 && (
            <div className="hn-warning">
              <strong>ATTENTION : certaines données sont indisponibles.</strong>
              {errors.map((error, index) => (
                <p key={index}>{error}</p>
              ))}
            </div>
          )}

          {active === "command" && (
            <>
              <div className="hn-hero">
                <div className="hn-hero-content">
                  <div className="hn-hero-eyebrow">CENTRAL COMMAND SYSTEM</div>
                  <h2>WELCOME TO MISSION CONTROL</h2>
                  <p>
                    Supervision centrale des activités et des services
                    de votre écosystème.
                  </p>
                </div>
                <div className="hn-orb">H</div>
              </div>

              <div className="hn-section-heading">
                <h2>APERÇU DE L'ÉCOSYSTÈME</h2>
                <span>DONNÉES DISPONIBLES</span>
              </div>

              <div className="hn-metrics">
                <Metric icon="◎" label="UTILISATEURS" value={metric("users")} detail="Profils enregistrés" />
                <Metric icon="◈" label="WALLETS" value={metric("wallets")} detail="Portefeuilles enregistrés" />
                <Metric icon="✧" label="XP TRANSACTIONS" value={metric("xp")} detail="Historique des XP" />
                <Metric icon="⬡" label="SECURITY ALERTS" value={metric("alerts")} detail="Alertes enregistrées" />
                <Metric icon="◇" label="ANNONCEURS" value={metric("advertisers")} detail="Dossiers annonceurs" />
                <Metric icon="▤" label="CAMPAGNES" value={metric("campaigns")} detail="Campagnes partenaires" />
                <Metric icon="＄" label="PAIEMENTS" value={metric("payments")} detail="Dossiers de paiement" />
              </div>

              <div className="hn-section-heading">
                <h2>MODULES DE L'ÉCOSYSTÈME</h2>
                <span>ARCHITECTURE HYPERNOVA</span>
              </div>

              <div className="hn-modules">
                {ECOSYSTEM.map(item => (
                  <ModuleCard key={item.title} item={item} />
                ))}
              </div>
            </>
          )}

          {active === "master" && (
            <>
              <div className="hn-section-heading">
                <h2>MASTER CONTROL</h2>
                <span>SUPERVISION GÉNÉRALE</span>
              </div>

              <div className="hn-metrics">
                <Metric icon="◎" label="UTILISATEURS" value={metric("users")} detail="Profils enregistrés" />
                <Metric icon="◈" label="WALLETS" value={metric("wallets")} detail="Portefeuilles" />
                <Metric icon="✧" label="XP" value={metric("xp")} detail="Transactions XP" />
                <Metric icon="◇" label="ANNONCEURS" value={metric("advertisers")} detail="Partenaires" />
                <Metric icon="▤" label="CAMPAGNES" value={metric("campaigns")} detail="Campagnes" />
                <Metric icon="＄" label="PAIEMENTS" value={metric("payments")} detail="Paiements" />
              </div>

              <div className="hn-info-panel">
                                                                 <div className="hn-section-heading">
  <h2>GESTION DES RÔLES DES TOKENS</h2>
  <span>CONTRÔLE ON-CHAIN · TESTNET</span>
</div>

<div className="hn-metrics">
        {TOKEN_ROLE_SYMBOLS.map(symbol => {
        const result = tokenRoleStatus[symbol];
        const supply = tokenSupplyStatus[symbol];

        return (
          <div className="hn-info-panel" key={symbol}>
            <h3>{symbol}</h3>

            <p>
              Supply totale : {supply?.status === "VÉRIFIÉ"
                ? supply.totalSupply
                : supply?.status || "EN ATTENTE"}
            </p>

            <p>
              Supply maximale : {supply?.status === "VÉRIFIÉ"
                ? supply.maxSupply
                : "NON DISPONIBLE"}
            </p>

            <p>
              Supply restante : {supply?.status === "VÉRIFIÉ"
                ? supply.remainingSupply
                : "NON DISPONIBLE"}
            </p>

            <p>
              Décimales : {supply?.status === "VÉRIFIÉ"
                ? supply.decimals
                : "NON DISPONIBLES"}
            </p>

            <p>
              DEFAULT_ADMIN_ROLE : {result?.status === "VÉRIFIÉ"
                ? result.isAdmin ? "ACTIF" : "NON ACCORDÉ"
                : "NON VÉRIFIÉ"}
            </p>

            <p>
              MINTER_ROLE : {result?.status === "VÉRIFIÉ"
                ? result.isMinter ? "ACTIF" : "NON ACCORDÉ"
                : "NON VÉRIFIÉ"}
            </p>

            <p className="hn-muted">
              Mint désactivé. Aucune transaction autorisée depuis ce panneau.
            </p>
          </div>
        );
      })}
</div>

<div className="hn-info-panel">
  <h3>RÈGLES DE PERMISSIONS</h3>
  <p>DEFAULT_ADMIN_ROLE : gestion des rôles du contrat.</p>
  <p>MINTER_ROLE : autorisation de créer des tokens.</p>
  <p>Le wallet administrateur pourra posséder les deux rôles.</p>
  <p className="hn-muted">
  Contrats déployés et vérifiés. La gestion des permissions reste en lecture seule depuis ce panneau.
</p>
</div>
                <h3>GESTION DU SYSTÈME</h3>
                <p>
                  Cette interface présente les données disponibles.
                  Les commandes sensibles, modifications de comptes
                  et opérations financières nécessitent des contrôles
                  serveur dédiés avant activation.
                </p>
              </div>
            </>
          )}
{active === "tokens" && (
  <>
    <div className="hn-section-heading">
      <h2>TOKEN & MINTER CONTROL</h2>
      <span>HYPERNOVA · TESTNET ONLY</span>
    </div>

    <div className="hn-info-panel">
      <h3>REGISTRE DES TOKENS</h3>
      <p>
        Vue centralisée des contrats HYPERNOVA sur les réseaux pris en charge.
      </p>
    </div>

    <div className="hn-metrics">
      {[
        { key: "hyperevm", name: "HyperEVM Testnet", chain: "998" },
        { key: "ethereum", name: "Ethereum Sepolia", chain: "11155111" },
        { key: "bnb", name: "BNB Testnet", chain: "97" },
        { key: "polygon", name: "Polygon Amoy", chain: "80002" },
        { key: "arbitrum", name: "Arbitrum Sepolia", chain: "421614" }
      ].map(network => {
        const tokens = getTokens(network.key);

        return (
          <div className="hn-info-panel" key={network.key}>
            <h3>{network.name}</h3>
            <p>Chain ID : {network.chain}</p>
            <p>Tokens enregistrés : {tokens.length}</p>

            {tokens.length === 0 ? (
              <p className="hn-muted">
                Aucun contrat enregistré.
              </p>
            ) : (
              tokens.map(token => (
                <div key={token.symbol}>
                  <p><strong>{token.symbol}</strong></p>
                  <p>
                    Contrat : {token.verified
                      ? "VÉRIFIÉ"
                      : "NON VÉRIFIÉ"}
                  </p>
                  <p>{token.address}</p>
                </div>
              ))
            )}
          </div>
        );
      })}
    </div>

          <div className="hn-section-heading">
      <h2>MINT SCANNER</h2>
      <span>SURVEILLANCE DES ÉMISSIONS · TESTNET</span>
    </div>

    <div className="hn-info-panel">
      <h3>ANALYSE AUTOMATIQUE DES MINTS</h3>
      <p>Réseau : HyperEVM Testnet · Chain ID 998</p>
      <p>
        Contrats disponibles :{" "}
        {getTokens("hyperevm").filter(token => token.verified).length}
</p>
      <p className="hn-muted">
  {getTokens("hyperevm").filter(
    token =>
      token.verified &&
      Number.isSafeInteger(token.deploymentBlock) &&
      token.deploymentBlock > 0
  ).length === 3
    ? "Trois contrats vérifiés et blocs de déploiement configurés. Chaque passage analyse jusqu'à 10 blocs par contrat."
    : "EN ATTENTE : les trois contrats vérifiés et leurs blocs de déploiement sont nécessaires."}
</p>
      <button
  type="button"
  onClick={scanVerifiedTokens}
  disabled={
    mintScanBusy ||
    getTokens("hyperevm").filter(
      token =>
        token.verified &&
        Number.isSafeInteger(token.deploymentBlock) &&
        token.deploymentBlock > 0
    ).length !== 3
  }
>
  {mintScanBusy ? "ANALYSE EN COURS..." : "SCANNER LES 3 TOKENS"}
</button>

{mintScanError ? (
  <p className="hn-muted">{mintScanError}</p>
) : null}

{mintScanResults.map(result => (
  <div key={result.token_address}>
    <p><strong>{result.symbol}</strong></p>
    <pre>{JSON.stringify(result, null, 2)}</pre>
  </div>
))}
      <p className="hn-muted">
        Analyse en lecture seule : aucun mint ni aucune transaction ne sera exécuté.
      </p>
    </div>
        <div className="hn-section-heading">
      <h2>SUPPLY & MINT CONTROL</h2>
      <span>CONTRÔLE DES ÉMISSIONS</span>
    </div>

    <div className="hn-metrics">
      {TOKEN_ROLE_SYMBOLS.map(symbol => {
        const result = tokenRoleStatus[symbol];

        return (
          <div className="hn-info-panel" key={symbol}>
            <h3>{symbol}</h3>
                        {tokenSupplyStatus[symbol]?.status === "VÉRIFIÉ" ? (
              <>
                <p>Supply totale : {tokenSupplyStatus[symbol].totalSupply}</p>
                <p>Supply maximale : {tokenSupplyStatus[symbol].maxSupply}</p>
                <p>Supply restante : {tokenSupplyStatus[symbol].remainingSupply}</p>
                <p>Décimales : {tokenSupplyStatus[symbol].decimals}</p>
              </>
            ) : (
              <p>
                Supply : {tokenSupplyStatus[symbol]?.status || "EN ATTENTE DU CONTRAT"}
              </p>
            )}
                          <p>
              MINTER_ROLE : {result?.status === "VÉRIFIÉ"
                ? result.isMinter ? "ACTIF" : "NON ACCORDÉ"
                : "NON VÉRIFIÉ"}
            </p>
            <p className="hn-muted">
  Contrats déployés et vérifiés. La gestion des permissions reste en lecture seule depuis ce panneau.
</p>
          </div>
        );
      })}
    </div>
      <TokenMintForm
  walletProvider={walletProvider}
  address={address}
  chainId={chainId}
  onSelectNetwork={onSelectNetwork}
/>

    <div className="hn-info-panel">
      <h3>COMMANDES ADMINISTRATEUR</h3>
      <p>Gestion des permissions MINTER.</p>
      <p>Attribution et révocation des rôles.</p>
      <p>Contrôle des émissions et des plafonds.</p>
    </div>
            <div className="hn-section-heading">
      <h2>HISTORIQUE DES MINTS</h2>
      <span>20 DERNIERS ÉVÉNEMENTS</span>
    </div>

    <div className="hn-alert-list">
      {mintEvents.length === 0 ? (
        <div className="hn-alert-empty">
          Aucun événement de mint enregistré.
        </div>
      ) : (
        mintEvents.map(event => (
          <div className="hn-alert-item" key={event.id}>
            <div className="hn-alert-title">
              <strong>{event.token_symbol}</strong>
              <span>CHAIN {event.chain_id}</span>
            </div>
            <p>Montant : {event.amount_formatted || "Non renseigné"}</p>
            <p>Destinataire : {event.recipient_address}</p>
            <p>Minter : {event.minter_address || "Non renseigné"}</p>
                        <p>Bloc : {event.block_number}</p>
            <p>Hash du bloc : {event.block_hash || "Non renseigné"}</p>
            <p>Contrat : {event.token_address}</p>
            <p>Transaction : {event.transaction_hash}</p>
            <p>Allocation : {event.allocation || "Non renseignée"}</p>
            <p>Gas utilisé : {event.gas_used || "Non renseigné"}</p>
            <p>Prix du gas (wei) : {event.gas_price_wei || "Non renseigné"}</p>
            <p>Frais : {event.transaction_fee_wei || "Non renseignés"} {event.fee_currency || ""}</p>
            <p>Confirmations : {event.confirmations ?? "Non renseignées"}</p>
            <p>Statut : {event.transaction_status || "Non renseigné"}</p>
            <small>
              Date : {event.block_timestamp
                ? new Date(event.block_timestamp).toLocaleString("fr-FR")
                : "Non renseignée"}
            </small>
          </div>
        ))
      )}
    </div>
  </>
)}

          {active === "security" && (
            <>
            <div className="hn-section-heading">
  <h2>GESTION DES ALERTES</h2>
  <span>20 DERNIÈRES ALERTES</span>
</div>

<div className="hn-metrics">
  <Metric
    icon="●"
    label="ACTIVES"
    value={securityAlerts.filter(
      alert => (alert.status || "ACTIVE").toUpperCase() === "ACTIVE"
    ).length}
    detail="Alertes à traiter"
  />

  <Metric
    icon="✓"
    label="RÉSOLUES"
    value={securityAlerts.filter(
      alert => (alert.status || "ACTIVE").toUpperCase() === "RESOLVED"
    ).length}
    detail="Historique conservé"
  />
  {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map(level => (
    <Metric
      key={level}
      icon="⬡"
      label={level}
      value={securityAlerts.filter(
        alert => (alert.severity || "LOW").toUpperCase() === level
      ).length}
      detail="Alertes enregistrées"
    />
  ))}
</div>
                                                                    <div style={{
  display: "flex",
  flexWrap: "wrap",
  gap: "8px",
  margin: "18px 0"
}}>
  {["ALL", "LOW", "MEDIUM", "HIGH", "CRITICAL"].map(level => (
    <button
      key={level}
      onClick={() => setSecurityFilter(level)}
      className="hn-refresh"
      style={{
        borderColor: securityFilter === level ? "#00d5ff" : "#214663",
        background: securityFilter === level ? "#10486a" : "#0b1c30"
      }}
    >
      {level === "ALL" ? "TOUTES" : level}
    </button>
  ))}
</div>
  <div style={{
  display: "flex",
  flexWrap: "wrap",
  gap: "8px",
  margin: "10px 0 18px"
}}>
  {["ALL", "ACTIVE", "RESOLVED"].map(status => (
    <button
      key={status}
      onClick={() => setStatusFilter(status)}
      className="hn-refresh"
      style={{
        borderColor: statusFilter === status ? "#00d5ff" : "#214663",
        background: statusFilter === status ? "#10486a" : "#0b1c30"
      }}
    >
      {status === "ALL"
        ? "TOUS LES STATUTS"
        : status === "ACTIVE"
        ? "ACTIVES"
        : "RÉSOLUES"}
    </button>
  ))}
</div>
  <div style={{
  margin: "18px 0",
  padding: "14px",
  border: "1px solid #234b68",
  borderRadius: "10px",
  background: "#0b1c30"
}}>
  <label style={{
    display: "block",
    color: "#00d5ff",
    fontSize: "10px",
    fontWeight: "900",
    marginBottom: "9px"
  }}>
    RECHERCHER PAR ADRESSE DE PORTEFEUILLE
  </label>

  <input
    type="text"
    value={walletSearch}
    onChange={event => setWalletSearch(event.target.value)}
    placeholder="Saisir une adresse ou une partie de l'adresse..."
    style={{
      width: "100%",
      padding: "12px",
      borderRadius: "7px",
      border: "1px solid #087fa8",
      background: "#071321",
      color: "#eaf5ff",
      outline: "none"
    }}
  />
</div>

<div className="hn-alert-list">
  {filteredSecurityAlerts.length === 0 ? (
    <div className="hn-alert-empty">Aucune alerte enregistrée.</div>
  ) : (
    filteredSecurityAlerts.map(alert => (
  <div className="hn-alert-item" key={alert.id}>
    <button
  className="hn-refresh"
  style={{ marginBottom: "12px" }}
  onClick={() => setSelectedAlert(alert)}
>
  ◈ VOIR DÉTAILS
</button>
    <div className="hn-alert-title">
      <strong>
        {alert.description || alert.alert_type || "Alerte sécurité"}
      </strong>
      <span>
        {alert.severity || "low"} · {(alert.status || "ACTIVE").toUpperCase()}
      </span>
    </div>

    <p>Portefeuille : {alert.wallet_address || "—"}</p>
    <p>Chain ID : {alert.chain_id ?? "—"}</p>

        <small>
      Créée le : {alert.created_at
        ? new Date(alert.created_at).toLocaleString("fr-FR")
        : "Date inconnue"}
    </small>

    {(alert.status || "ACTIVE").toUpperCase() === "RESOLVED" && (
      <small style={{ display: "block", marginTop: "6px" }}>
        Résolue le : {alert.resolved_at
          ? new Date(alert.resolved_at).toLocaleString("fr-FR")
          : "Date non disponible"}
      </small>
    )}

    {(alert.status || "ACTIVE").toUpperCase() === "ACTIVE" && (
      <button
        className="hn-refresh"
        style={{ marginTop: "12px" }}
        onClick={() => resolveSecurityAlert(alert.id)}
        disabled={resolvingId === alert.id}
      >
        {resolvingId === alert.id
          ? "ENREGISTREMENT..."
          : "✓ MARQUER COMME RÉSOLUE"}
      </button>
    )}
  </div>
))
  )}
</div>
  {selectedAlert && (
  <div className="hn-alert-item" style={{ marginTop: "16px" }}>
    <div className="hn-alert-title">
      <strong>◈ DÉTAILS DE L’ALERTE</strong>
    </div>

    <p>Portefeuille : {selectedAlert.wallet_address || "—"}</p>
    <p>Type : {selectedAlert.alert_type || "—"}</p>
    <p>Description : {selectedAlert.description || "—"}</p>
    <p>Gravité : {selectedAlert.severity || "—"}</p>
    <p>Chain ID : {selectedAlert.chain_id ?? "—"}</p>
    <p>Statut : {selectedAlert.status || "—"}</p>
    <p>Créée le : {selectedAlert.created_at ? new Date(selectedAlert.created_at).toLocaleString("fr-FR") : "—"}</p>
    <p>Résolue le : {selectedAlert.resolved_at ? new Date(selectedAlert.resolved_at).toLocaleString("fr-FR") : "Non résolue"}</p>

    <button
      className="hn-refresh"
      onClick={() => setSelectedAlert(null)}
    >
      FERMER LES DÉTAILS
    </button>
  </div>
)}
              <div className="hn-section-heading">
                <h2>SECURITY CENTER</h2>
                <span>SURVEILLANCE</span>
              </div>

              <div className="hn-metrics">
                <Metric icon="⬡" label="ALERTES ENREGISTRÉES" value={metric("alerts")} detail="Table security_alerts" />
                <Metric icon="◈" label="WALLETS ENREGISTRÉS" value={metric("wallets")} detail="Portefeuilles connus" />
                <Metric icon="◎" label="UTILISATEURS" value={metric("users")} detail="Profils enregistrés" />
              </div>

              <div className="hn-info-panel">
                <h3>HYPERNOVA AI / WALLET GUARDIAN</h3>
                <p>
                  Le module prévu surveillera les mouvements suspects,
                  analysera les activités de trading et préparera des ordres
                  qui ne seront soumis qu'après validation de l'utilisateur.
                </p>
                <p className="hn-muted">
  Les compteurs distinguent les niveaux de gravité.
  Les alertes sont classées par gravité et par statut.
L'administrateur peut marquer une alerte comme résolue.
L'historique des alertes est conservé.
</p>
              </div>
            </>
          )}

          {active === "partners" && (
            <>
              <div className="hn-section-heading">
                <h2>PARTNERS & PAYMENTS</h2>
                <span>GESTION DES PARTENAIRES</span>
              </div>

              <div className="hn-metrics">
                <Metric icon="◇" label="ANNONCEURS" value={metric("advertisers")} detail="Dossiers annonceurs" />
                <Metric icon="▤" label="CAMPAGNES" value={metric("campaigns")} detail="Campagnes enregistrées" />
                <Metric icon="＄" label="PAIEMENTS" value={metric("payments")} detail="Dossiers de paiement" />
              </div>

              <div className="hn-partner-portal">
                <AdminPortal />
              </div>
            </>
          )}

          <footer className="hn-footer">
            HYPERNOVA CONTROL CENTER · ADMINISTRATOR ACCESS
          </footer>
        </section>
      </div>
    </main>
  );
}

const css = `
* {
  box-sizing: border-box;
}

.hn-page {
  min-height: 100vh;
  background: radial-gradient(ellipse at 75% 5%, #103b5b55, transparent 40%), #030812;
  color: #eaf5ff;
  font-family: Arial, sans-serif;
}

.hn-topbar {
  min-height: 82px;
  padding: 16px 28px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  background: linear-gradient(90deg, #071321, #0b1c30, #071321);
  border-bottom: 1px solid #087da5;
  box-shadow: 0 5px 25px #00bfff15;
}

.hn-logo {
  color: #00d5ff;
  font-size: 27px;
  font-weight: 900;
  letter-spacing: 5px;
  text-shadow: 0 0 18px #00bfff77;
}

.hn-logo span { color: white; }

.hn-top-subtitle {
  color: #7799b7;
  font-size: 9px;
  letter-spacing: 3px;
  margin-top: 6px;
}

.hn-admin-status {
  color: #75e6b4;
  font-size: 10px;
  font-weight: 900;
  display: flex;
  align-items: center;
  gap: 9px;
  border: 1px solid #245b4c;
  border-radius: 20px;
  padding: 10px 15px;
  background: #10271f;
}

.hn-live-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  flex-shrink: 0;
  border-radius: 50%;
  background: #35e6a1;
  box-shadow: 0 0 12px #35e6a1;
}

.hn-layout {
  display: grid;
  grid-template-columns: 255px minmax(0, 1fr);
  min-height: calc(100vh - 82px);
}

.hn-sidebar {
  padding: 25px 14px;
  background: linear-gradient(180deg, #081625, #050d19);
  border-right: 1px solid #17415d;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hn-sidebar-label {
  color: #6386a5;
  font-size: 9px;
  font-weight: 900;
  letter-spacing: 2px;
  padding: 10px;
}

.hn-nav {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.hn-nav-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 11px;
  text-align: left;
  padding: 15px 11px;
  border-radius: 10px;
  border: 1px solid #142b40;
  background: #0a1726;
  color: #91a8c1;
  cursor: pointer;
  transition: 0.2s ease;
}

.hn-nav-item:hover {
  border-color: #087fa8;
  background: #102b42;
}

.hn-nav-item.active {
  color: white;
  background: linear-gradient(100deg, #10486a, #10243b);
  border-color: #00bce8;
  box-shadow: 0 0 20px #00bfff22;
}

.hn-nav-icon {
  color: #00d5ff;
  font-size: 21px;
  width: 27px;
  text-align: center;
}

.hn-nav-text {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 9px;
}

.hn-nav-text small {
  color: #7894af;
  font-size: 9px;
}

.hn-nav-arrow {
  margin-left: auto;
  color: #00d5ff;
  font-size: 23px;
}

.hn-sidebar-bottom {
  margin-top: auto;
  padding-top: 25px;
  border-top: 1px solid #183149;
}

.hn-system-status {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #8be4c0;
  font-size: 9px;
  padding: 10px;
}

.hn-last-update {
  color: #71859e;
  font-size: 10px;
  line-height: 1.8;
  padding: 10px;
}

.hn-content {
  min-width: 0;
  padding: 30px;
  background-image:
    linear-gradient(#16405a12 1px, transparent 1px),
    linear-gradient(90deg, #16405a12 1px, transparent 1px);
  background-size: 35px 35px;
}

.hn-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 15px;
  margin-bottom: 25px;
}

.hn-eyebrow {
  color: #00d5ff;
  font-size: 9px;
  letter-spacing: 3px;
  font-weight: 900;
}

.hn-heading h1 {
  font-size: 26px;
  margin: 10px 0;
  letter-spacing: 2px;
}

.hn-heading p {
  color: #8197b0;
  font-size: 12px;
  line-height: 1.7;
}

.hn-refresh {
  color: #00d5ff;
  background: linear-gradient(120deg, #10334c, #0b1c30);
  border: 1px solid #087fa8;
  border-radius: 8px;
  padding: 12px 17px;
  font-size: 10px;
  font-weight: 900;
  cursor: pointer;
}

.hn-refresh:hover {
  box-shadow: 0 0 18px #00bfff33;
}

.hn-refresh:disabled { opacity: 0.5; }

.hn-hero {
  position: relative;
  min-height: 205px;
  padding: 32px;
  border-radius: 16px;
  border: 1px solid #087da5;
  background:
    radial-gradient(circle at 85% 50%, #087ba455, transparent 35%),
    linear-gradient(115deg, #102b48, #071526 75%);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  overflow: hidden;
  box-shadow: 0 10px 35px #001c3344;
}

.hn-hero-content {
  position: relative;
  z-index: 1;
}

.hn-hero-eyebrow {
  color: #00d5ff;
  font-size: 10px;
  letter-spacing: 4px;
  font-weight: 900;
}

.hn-hero h2 {
  font-size: 27px;
  letter-spacing: 2px;
  margin: 15px 0;
  text-shadow: 0 0 20px #00bfff33;
}

.hn-hero p {
  color: #a0b6ce;
  font-size: 12px;
  line-height: 1.8;
  max-width: 450px;
}

.hn-orb {
  width: 115px;
  height: 115px;
  flex: 0 0 115px;
  border: 1px solid #00d5ff;
  border-radius: 50%;
  color: #00d5ff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 52px;
  font-weight: 900;
  box-shadow: 0 0 40px #00bfff55, inset 0 0 30px #00bfff33;
  text-shadow: 0 0 20px #00d5ff;
}

.hn-section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin: 30px 0 17px;
  padding-bottom: 12px;
  border-bottom: 1px solid #193750;
}

.hn-section-heading h2 {
  color: #eaf5ff;
  font-size: 13px;
  letter-spacing: 2px;
}

.hn-section-heading span {
  color: #63819f;
  font-size: 9px;
  letter-spacing: 1px;
}

.hn-metrics {
    display: grid;
  grid-template-columns: repeat(auto-fit, minmax(155px, 1fr));
  gap: 14px;
}

.hn-metric {
  min-width: 0;
  padding: 19px;
  border-radius: 12px;
  background: linear-gradient(145deg, #11243a, #091525);
  border: 1px solid #214663;
  box-shadow: 0 5px 18px #00000033;
  transition: 0.2s ease;
}

.hn-metric:hover {
  border-color: #00bce8;
  transform: translateY(-2px);
  box-shadow: 0 8px 22px #00bfff18;
}

.hn-metric-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 17px;
}

.hn-metric-icon {
  color: #00d5ff;
  font-size: 22px;
}

.hn-metric-label {
  color: #8aa5c0;
  font-size: 9px;
  font-weight: 900;
  letter-spacing: 1px;
}

.hn-metric-value {
  font-size: 30px;
  font-weight: 900;
  margin-top: 10px;
  color: white;
}

.hn-metric-detail {
  color: #718ba5;
  font-size: 10px;
  margin-top: 7px;
}

.hn-modules {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 14px;
}

.hn-module {
  padding: 19px;
  background: linear-gradient(145deg, #102239, #091525);
  border: 1px solid #1c405b;
  border-radius: 12px;
  transition: 0.2s ease;
}

.hn-module:hover {
  border-color: #00bce8;
  box-shadow: 0 0 20px #00bfff18;
  transform: translateY(-2px);
}

.hn-module-icon {
  color: #00d5ff;
  font-size: 27px;
  margin-bottom: 14px;
}

.hn-module-title {
  color: #eaf5ff;
  font-weight: 900;
  font-size: 11px;
  letter-spacing: 1px;
}

.hn-module-desc {
  color: #8197b0;
  font-size: 11px;
  line-height: 1.7;
  margin: 10px 0;
}

.hn-module-status {
  color: #54c9e8;
  font-size: 8px;
  letter-spacing: 1px;
  font-weight: 900;
}

.hn-info-panel {
  margin-top: 20px;
  padding: 22px;
  border-radius: 12px;
  background: linear-gradient(145deg, #102239, #091525);
  border: 1px solid #234b68;
  color: #a7bbd1;
  font-size: 12px;
  line-height: 1.9;
}

.hn-info-panel h3 {
  color: #00d5ff;
  font-size: 13px;
  margin-bottom: 12px;
  letter-spacing: 1px;
}

.hn-muted {
  color: #718ba5;
  margin-top: 12px;
}
.hn-alert-list {
  display: grid;
  gap: 10px;
}

.hn-alert-item {
  padding: 14px;
  border: 1px solid #234b68;
  border-radius: 10px;
  background: linear-gradient(145deg, #102239, #091525);
}

.hn-alert-title {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  color: #eaf5ff;
  font-size: 12px;
}

.hn-alert-title span {
  color: #f1d39a;
  font-size: 9px;
  text-transform: uppercase;
}

.hn-alert-item p {
  color: #8fa8c1;
  font-size: 10px;
  margin-top: 8px;
  overflow-wrap: anywhere;
}

.hn-alert-item small {
  display: block;
  color: #718ba5;
  font-size: 9px;
  margin-top: 8px;
}

.hn-alert-empty {
  padding: 18px;
  border: 1px dashed #234b68;
  border-radius: 10px;
  color: #8fa8c1;
  font-size: 11px;
}

.hn-warning {
  background: #302719;
  border: 1px solid #755a2b;
  border-radius: 9px;
  padding: 14px;
  color: #f1d39a;
  font-size: 11px;
  margin-bottom: 16px;
}

.hn-error {
  color: #ff9292;
  font-size: 11px;
}

.hn-footer {
  border-top: 1px solid #1b3048;
  color: #5c7692;
  font-size: 9px;
  letter-spacing: 2px;
  text-align: center;
  padding: 25px 0;
  margin-top: 35px;
}

.hn-loading {
  min-height: 80vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 12px;
  color: #9ab2ca;
  font-size: 12px;
  text-align: center;
}

.hn-access {
  min-height: 80vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  text-align: center;
  padding: 20px;
}

.hn-access h2 {
  color: #ff7474;
  letter-spacing: 3px;
}

.hn-access p {
  color: #a7bbd1;
  font-size: 12px;
}

.hn-partner-portal {
  margin-top: 20px;
  min-width: 0;
}

@media (max-width: 760px) {
  .hn-layout { grid-template-columns: 1fr; }

  .hn-sidebar {
    border-right: 0;
    border-bottom: 1px solid #18314b;
    padding: 12px;
  }

  .hn-nav {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .hn-content { padding: 16px; }

  .hn-hero {
    padding: 20px;
    min-height: 165px;
  }

  .hn-hero h2 { font-size: 21px; }

  .hn-orb {
    width: 75px;
    height: 75px;
    flex-basis: 75px;
    font-size: 34px;
  }
}

@media (max-width: 420px) {
  .hn-topbar { padding: 12px; }
  .hn-logo { font-size: 22px; }
  .hn-heading h1 { font-size: 19px; }
  .hn-hero h2 { font-size: 17px; }
  .hn-orb { display: none; }
  .hn-nav { grid-template-columns: 1fr; }

  .hn-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .hn-metric { padding: 13px; }
  .hn-metric-value { font-size: 24px; }
}
`;
                                                               
