import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import AdminPortal from "./AdminPortal.web";

const MODULES = [
  { id: "command", icon: "⌘", label: "COMMAND CENTER", desc: "Vue générale" },
  { id: "master", icon: "◈", label: "MASTER CONTROL", desc: "Gestion du système" },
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
  { key: "payments", table: "partner_payments", label: "Paiements" }
];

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

export default function HypernovaControlCenter() {
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);
  const [active, setActive] = useState("command");
  const [counts, setCounts] = useState({});
  const [errors, setErrors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState("");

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

      const results = await Promise.all(
        TABLES.map(async item => {
          const { count, error } = await supabase
            .from(item.table)
            .select("*", { count: "exact", head: true });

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

  const metric = key => counts[key] ?? "—";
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

          {active === "security" && (
            <>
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
                  La surveillance automatique et l'analyse avancée
                  restent à développer. Le compteur actuel ne distingue
                  pas les alertes actives, résolues ou critiques.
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
  background: #050a14;
  color: #eaf5ff;
  font-family: Arial, sans-serif;
}

.hn-topbar {
  min-height: 76px;
  padding: 15px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  background: #091321;
  border-bottom: 1px solid #18314b;
}

.hn-logo {
  color: #00d5ff;
  font-size: 25px;
  font-weight: 900;
  letter-spacing: 4px;
}

.hn-logo span {
  color: white;
}

.hn-top-subtitle {
  color: #718da9;
  font-size: 9px;
  letter-spacing: 2px;
  margin-top: 5px;
}

.hn-admin-status {
  color: #75e6b4;
  font-size: 10px;
  font-weight: 900;
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid #245b4c;
  border-radius: 20px;
  padding: 9px 12px;
  background: #10271f;
}

.hn-live-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 50%;
  background: #35e6a1;
  box-shadow: 0 0 10px #35e6a1;
}

.hn-layout {
  display: grid;
  grid-template-columns: 235px minmax(0, 1fr);
  min-height: calc(100vh - 76px);
}

.hn-sidebar {
  padding: 24px 13px;
  background: #081321;
  border-right: 1px solid #18314b;
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.hn-sidebar-label {
  color: #617d99;
  font-size: 9px;
  font-weight: 900;
  letter-spacing: 2px;
  padding: 8px 10px;
}

.hn-nav {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.hn-nav-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  padding: 12px 9px;
  border-radius: 9px;
  border: 1px solid transparent;
  background: transparent;
  color: #91a8c1;
  cursor: pointer;
}

.hn-nav-item.active {
  color: white;
  background: linear-gradient(100deg, #103957, #10233a);
  border-color: #087fa8;
  box-shadow: 0 0 15px #00bde522;
}

.hn-nav-icon {
  color: #00d5ff;
  font-size: 20px;
  width: 25px;
  text-align: center;
}

.hn-nav-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 9px;
}

.hn-nav-text small {
  color: #718da9;
  font-size: 9px;
}

.hn-nav-arrow {
  margin-left: auto;
  color: #00d5ff;
  font-size: 22px;
}

.hn-sidebar-bottom {
  margin-top: auto;
  padding-top: 25px;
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
  padding: 25px;
}

.hn-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 15px;
  margin-bottom: 22px;
}

.hn-eyebrow {
  color: #00d5ff;
  font-size: 9px;
  letter-spacing: 2px;
  font-weight: 900;
}

.hn-heading h1 {
  font-size: 24px;
  margin: 9px 0;
  letter-spacing: 1px;
}

.hn-heading p {
  color: #8197b0;
  font-size: 12px;
  line-height: 1.6;
}

.hn-refresh {
  color: #00d5ff;
  background: #0d263b;
  border: 1px solid #17618a;
  border-radius: 8px;
  padding: 11px 15px;
  font-size: 10px;
  font-weight: 900;
  cursor: pointer;
}

.hn-refresh:disabled {
  opacity: 0.5;
}

.hn-hero {
  min-height: 165px;
  padding: 25px;
  border-radius: 15px;
  border: 1px solid #155477;
  background:
    radial-gradient(circle at 85% 50%, #10517a, transparent 38%),
    linear-gradient(110deg, #102a46, #0a1729);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  overflow: hidden;
}

.hn-hero-eyebrow {
  color: #00d5ff;
  font-size: 9px;
  letter-spacing: 3px;
  font-weight: 900;
}

.hn-hero h2 {
  font-size: 23px;
  letter-spacing: 1px;
  margin: 12px 0;
}

.hn-hero p {
  color: #a0b6ce;
  font-size: 12px;
  line-height: 1.7;
  max-width: 430px;
}

.hn-orb {
  width: 95px;
  height: 95px;
  flex: 0 0 95px;
  border: 1px solid #00d5ff;
  border-radius: 50%;
  color: #00d5ff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 44px;
  font-weight: 900;
  box-shadow: 0 0 35px #00bfff44, inset 0 0 25px #00bfff22;
}

.hn-section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin: 27px 0 15px;
}

.hn-section-heading h2 {
  color: #eaf5ff;
  font-size: 13px;
  letter-spacing: 1px;
}

.hn-section-heading span {
  color: #63819f;
  font-size: 9px;
  letter-spacing: 1px;
}

.hn-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
  gap: 12px;
}

.hn-metric {
  min-width: 0;
  padding: 16px;
  border-radius: 11px;
  background: linear-gradient(145deg, #111f32, #0b1525);
  border: 1px solid #203c58;
}

.hn-metric-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 15px;
}

.hn-metric-icon {
  color: #00d5ff;
  font-size: 20px;
}

.hn-metric-label {
  color: #8aa5c0;
  font-size: 9px;
  font-weight: 900;
  letter-spacing: 1px;
}

.hn-metric-value {
  font-size: 28px;
  font-weight: 900;
  margin-top: 9px;
  color: white;
}

.hn-metric-detail {
  color: #647f9b;
  font-size: 10px;
  margin-top: 6px;
}

.hn-modules {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}

.hn-module {
  padding: 16px;
  background: #0c192a;
  border: 1px solid #1c3854;
  border-radius: 11px;
}

.hn-module-icon {
  color: #00d5ff;
  font-size: 24px;
  margin-bottom: 12px;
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
  line-height: 1.6;
  margin: 9px 0;
}

.hn-module-status {
  color: #54c9e8;
  font-size: 8px;
  letter-spacing: 1px;
  font-weight: 900;
}

.hn-info-panel {
  margin-top: 18px;
  padding: 20px;
  border-radius: 12px;
  background: #101d30;
  border: 1px solid #23415e;
  color: #a7bbd1;
  font-size: 12px;
  line-height: 1.8;
}

.hn-info-panel h3 {
  color: #00d5ff;
  font-size: 13px;
  margin-bottom: 10px;
}

.hn-muted {
  color: #718ba5;
  margin-top: 10px;
}

.hn-warning {
  background: #302719;
  border: 1px solid #755a2b;
  border-radius: 9px;
  padding: 13px;
  color: #f1d39a;
  font-size: 11px;
  margin-bottom: 15px;
}

.hn-error {
  color: #ff9292;
  font-size: 11px;
}

.hn-footer {
  border-top: 1px solid #1b3048;
  color: #5c7692;
  font-size: 9px;
  letter-spacing: 1px;
  text-align: center;
  padding: 25px 0;
  margin-top: 30px;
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

@media (max-width: 760px) {
  .hn-layout {
    grid-template-columns: 1fr;
  }

  .hn-sidebar {
    border-right: 0;
    border-bottom: 1px solid #18314b;
    padding: 12px;
  }

  .hn-nav {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .hn-content {
    padding: 16px;
  }

  .hn-hero {
    padding: 18px;
  }

  .hn-orb {
    width: 65px;
    height: 65px;
    flex-basis: 65px;
    font-size: 30px;
  }
}

@media (max-width: 420px) {
  .hn-topbar {
    padding: 12px;
  }

  .hn-heading h1 {
    font-size: 19px;
  }

  .hn-hero h2 {
    font-size: 17px;
  }

  .hn-orb {
    display: none;
  }

  .hn-nav {
    grid-template-columns: 1fr;
  }

  .hn-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
`;
           
