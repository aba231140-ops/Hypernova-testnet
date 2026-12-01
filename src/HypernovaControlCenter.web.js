
import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import AdminPortal from "./AdminPortal.web";
import HypernovaControlCenter from "./src/HypernovaControlCenter.web";

const MODULES = [
  { id: "command", label: "HYPERNOVA COMMAND" },
  { id: "master", label: "MASTER CONTROL" },
  { id: "security", label: "SECURITY CENTER" },
  { id: "partners", label: "PARTNERS & PAYMENTS" }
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

function Metric({ label, value, note }) {
  return (
    <div style={styles.metric}>
      <div style={styles.metricLabel}>{label}</div>
      <div style={styles.metricValue}>{value}</div>
      <div style={styles.note}>{note}</div>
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

  if (checking) {
    return (
      <main style={styles.page}>
        <h2>HYPERNOVA</h2>
        <p>Vérification de l'accès administrateur...</p>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main style={styles.page}>
        <h1 style={styles.brand}>HYPERNOVA</h1>
        <h2>CONTROL CENTER</h2>
        <p style={styles.danger}>
          ACCÈS ADMINISTRATEUR REFUSÉ
        </p>
        <p>Accès réservé à l'administrateur autorisé.</p>
        {errors.map((error, index) => (
          <p key={index} style={styles.danger}>{error}</p>
        ))}
      </main>
    );
  }

  const metric = (key) => counts[key] ?? "—";

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <div>
          <h1 style={styles.brand}>HYPERNOVA</h1>
          <p style={styles.subtitle}>CONTROL CENTER</p>
        </div>
        <span style={styles.status}>ADMINISTRATOR</span>
      </header>

      <section style={styles.hero}>
        <p style={styles.eyebrow}>COMMAND SYSTEM</p>
        <h2 style={styles.heroTitle}>MISSION CONTROL</h2>
        <p style={styles.note}>
          Centre central de gestion et de surveillance HYPERNOVA.
        </p>
        <button
          style={styles.button}
          onClick={loadControlCenter}
          disabled={loading}
        >
          {loading ? "ACTUALISATION..." : "ACTUALISER LES DONNÉES"}
        </button>
        <p style={styles.note}>
          Dernière vérification : {updatedAt || "—"}
        </p>
      </section>

      <nav style={styles.navigation}>
        {MODULES.map(item => (
          <button
            key={item.id}
            onClick={() => setActive(item.id)}
            style={{
              ...styles.navButton,
              ...(active === item.id ? styles.selected : {})
            }}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {errors.length > 0 && (
        <section style={styles.warning}>
          <strong>Certains compteurs sont indisponibles :</strong>
          {errors.map((error, index) => (
            <p key={index}>{error}</p>
          ))}
        </section>
      )}

      {active === "command" && (
        <>
          <h2 style={styles.sectionTitle}>VUE OPÉRATIONNELLE</h2>
          <div style={styles.grid}>
            <Metric label="UTILISATEURS" value={metric("users")} note="Profils enregistrés" />
            <Metric label="WALLETS" value={metric("wallets")} note="Portefeuilles enregistrés" />
            <Metric label="TRANSACTIONS XP" value={metric("xp")} note="Historique XP" />
            <Metric label="ALERTES SÉCURITÉ" value={metric("alerts")} note="Enregistrements de sécurité" />
            <Metric label="ANNONCEURS" value={metric("advertisers")} note="Dossiers annonceurs" />
            <Metric label="CAMPAGNES" value={metric("campaigns")} note="Campagnes partenaires" />
            <Metric label="PAIEMENTS" value={metric("payments")} note="Dossiers de paiement" />
          </div>
        </>
      )}

      {active === "master" && (
        <>
          <h2 style={styles.sectionTitle}>MASTER CONTROL</h2>
          <div style={styles.grid}>
            <Metric label="UTILISATEURS" value={metric("users")} note="Profils" />
            <Metric label="WALLETS" value={metric("wallets")} note="Portefeuilles" />
            <Metric label="XP" value={metric("xp")} note="Transactions XP" />
            <Metric label="ANNONCEURS" value={metric("advertisers")} note="Partenaires" />
            <Metric label="CAMPAGNES" value={metric("campaigns")} note="Campagnes" />
            <Metric label="PAIEMENTS" value={metric("payments")} note="Paiements" />
          </div>
          <p style={styles.warning}>
            Cette première version affiche les données en lecture seule.
            Les actions sensibles seront ajoutées après vérification
            de leurs autorisations serveur.
          </p>
        </>
      )}

      {active === "security" && (
        <>
          <h2 style={styles.sectionTitle}>SECURITY CENTER</h2>
          <div style={styles.grid}>
            <Metric
              label="ALERTES ENREGISTRÉES"
              value={metric("alerts")}
              note="Table security_alerts"
            />
          </div>
          <p style={styles.warning}>
            Le compteur indique le nombre d'enregistrements.
            Il ne distingue pas encore les alertes actives,
            résolues ou critiques.
          </p>
        </>
      )}

      {active === "partners" && (
        <>
          <h2 style={styles.sectionTitle}>PARTNERS & PAYMENTS</h2>
          <AdminPortal />
        </>
      )}

      <footer style={styles.footer}>
        HYPERNOVA CONTROL CENTER · {new Date().getFullYear()}
      </footer>
    </main>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    padding: 20,
    boxSizing: "border-box",
    background: "radial-gradient(circle at top, #102b4c, #070d1b 55%, #040711)",
    color: "#ffffff",
    fontFamily: "Arial, sans-serif"
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    borderBottom: "1px solid #203958",
    paddingBottom: 15
  },
  brand: {
    color: "#00d5ff",
    fontSize: 27,
    fontWeight: 900,
    letterSpacing: 3,
    margin: 0
  },
  subtitle: {
    color: "#91a9c5",
    fontSize: 11,
    letterSpacing: 3
  },
  status: {
    color: "#75e6b4",
    background: "#10352e",
    border: "1px solid #24634f",
    borderRadius: 20,
    padding: "8px 12px",
    fontSize: 10,
    fontWeight: 900
  },
  hero: {
    marginTop: 22,
    padding: 20,
    borderRadius: 16,
    border: "1px solid #1d456b",
    background: "linear-gradient(120deg, #102e4c, #10192d)"
  },
  eyebrow: {
    color: "#00d5ff",
    fontSize: 10,
    letterSpacing: 2
  },
  heroTitle: {
    fontSize: 27,
    margin: "8px 0"
  },
  note: {
    color: "#9aacc5",
    fontSize: 12,
    lineHeight: 1.6
  },
  button: {
    background: "#087fc1",
    color: "#ffffff",
    border: 0,
    borderRadius: 8,
    padding: 13,
    fontWeight: 900,
    marginTop: 10
  },
  navigation: {
    display: "flex",
    gap: 8,
    overflowX: "auto",
    padding: "18px 0"
  },
  navButton: {
    flex: "0 0 auto",
    padding: 12,
    background: "#111b30",
    color: "#a9bad0",
    border: "1px solid #263d5a",
    borderRadius: 9,
    fontSize: 10,
    fontWeight: 900
  },
  selected: {
    background: "#07517b",
    borderColor: "#00d5ff",
    color: "#ffffff"
  },
  sectionTitle: {
    color: "#00d5ff",
    fontSize: 17,
    letterSpacing: 1,
    margin: "15px 0"
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))",
    gap: 12
  },
  metric: {
    background: "#111d32",
    border: "1px solid #263e5e",
    borderRadius: 12,
    padding: 16
  },
  metricLabel: {
    color: "#82a2c3",
    fontSize: 10,
    fontWeight: 900,
    letterSpacing: 1
  },
  metricValue: {
    color: "#ffffff",
    fontSize: 29,
    fontWeight: 900,
    marginTop: 10
  },
  warning: {
    background: "#292318",
    border: "1px solid #66512b",
    borderRadius: 9,
    padding: 13,
    color: "#f2d39a",
    fontSize: 12,
    lineHeight: 1.6,
    marginTop: 15
  },
  danger: {
    color: "#ff9292"
  },
  footer: {
    color: "#61758f",
    textAlign: "center",
    fontSize: 9,
    padding: "28px 0"
  }
};
    
