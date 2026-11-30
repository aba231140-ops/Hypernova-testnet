
import React, { useEffect, useState } from "react";
import { supabase } from "./supabase";

export default function AdminPortal() {
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState("");
  const [advertisers, setAdvertisers] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [payments, setPayments] = useState([]);
  const [paymentStats, setPaymentStats] = useState({
  real_revenue_by_currency: {},
  test_payments_count: 0,
  real_pending_count: 0,
});
  const [selectedCampaignId, setSelectedCampaignId] = useState("");
const [paymentAmount, setPaymentAmount] = useState("");
const [paymentCurrency, setPaymentCurrency] = useState("USD");
const [paymentProvider, setPaymentProvider] = useState("");
const [paymentReference, setPaymentReference] = useState("");
const [paymentBusy, setPaymentBusy] = useState(false);

  async function loadAdminData() {
    setLoading(true);
    setError("");

    try {
      const { data: admin, error: adminError } =
        await supabase.rpc("is_hypernova_admin");

      if (adminError) throw adminError;

      if (admin !== true) {
        setIsAdmin(false);
        setLoading(false);
        return;
      }

      setIsAdmin(true);

      const results = await Promise.all([
        supabase
          .from("advertisers")
          .select("*")
          .order("created_at", { ascending: false }),

        supabase
          .from("partner_campaigns")
          .select("*")
          .order("created_at", { ascending: false }),

        supabase
          .from("partner_payments")
          .select("*")
          .order("created_at", { ascending: false }),
      ]);

      for (const result of results) {
        if (result.error) throw result.error;
      }

      setAdvertisers(results[0].data || []);
      setCampaigns(results[1].data || []);
      setPayments(results[2].data || []);
      const { data: stats, error: statsError } =
  await supabase.rpc("get_hypernova_payment_stats");

if (statsError) throw statsError;

setPaymentStats(
  stats || {
    real_revenue_by_currency: {},
    test_payments_count: 0,
    real_pending_count: 0,
  }
);
  await supabase.rpc("get_hypernova_payment_stats");

if (statsError) throw statsError;

setPaymentStats(
  stats || {
    real_revenue_by_currency: {},
    test_payments_count: 0,
    real_pending_count: 0,
  }
);
    } catch (err) {
      setError(err.message || "Erreur de chargement");
    } finally {
      setLoading(false);
    }
  }

  
  async function updateStatus(table, id, status) {
    const { error } = await supabase
      .from(table)
      .update({ status })
      .eq("id", id);

    if (error) {
      alert("Erreur : " + error.message);
      return;
    }

    alert("Statut mis à jour avec succès.");
    await loadAdminData();
  }

  async function createPayment(event) {
    event.preventDefault();

    if (!selectedCampaignId) {
      alert("Sélectionne une campagne approuvée.");
      return;
    }

    const amount = Number(paymentAmount);

    if (!Number.isFinite(amount) || amount <= 0) {
      alert("Saisis un montant supérieur à zéro.");
      return;
    }

    if (!paymentCurrency.trim()) {
      alert("Saisis la devise du paiement.");
      return;
    }

    setPaymentBusy(true);

    try {
      const { error } = await supabase.rpc(
        "admin_create_partner_payment",
        {
          p_campaign_id: selectedCampaignId,
          p_amount: amount,
          p_currency: paymentCurrency.trim().toUpperCase(),
          p_payment_provider: paymentProvider.trim() || null,
          p_payment_reference: paymentReference.trim() || null,
        }
      );

      if (error) throw error;

      alert("Dossier de paiement créé avec le statut pending.");

      setSelectedCampaignId("");
      setPaymentAmount("");
      setPaymentCurrency("USD");
      setPaymentProvider("");
      setPaymentReference("");

      await loadAdminData();
    } catch (err) {
      alert("Erreur : " + (err.message || "Erreur inconnue"));
    } finally {
      setPaymentBusy(false);
    }
  }
  

async function createPayment(event) {
  event.preventDefault();

  if (!selectedCampaignId) {
    alert("Sélectionne une campagne approuvée.");
    return;
  }

  const amount = Number(paymentAmount);

  if (!Number.isFinite(amount) || amount <= 0) {
    alert("Saisis un montant supérieur à zéro.");
    return;
  }

  if (!paymentCurrency.trim()) {
    alert("Saisis la devise du paiement.");
    return;
  }

  setPaymentBusy(true);

  try {
    const { data: paymentId, error } = await supabase.rpc(
      "admin_create_partner_payment",
      {
        p_campaign_id: selectedCampaignId,
        p_amount: amount,
        p_currency: paymentCurrency.trim().toUpperCase(),
        p_payment_provider: paymentProvider.trim() || null,
        p_payment_reference: paymentReference.trim() || null,
      }
    );

    if (error) throw error;

    if (!paymentId) {
      throw new Error("Identifiant du paiement introuvable.");
    }

    setSelectedCampaignId("");
    setPaymentAmount("");
    setPaymentCurrency("USD");
    setPaymentProvider("");
    setPaymentReference("");

    await loadAdminData();

    const { data: emailData, error: emailError } =
      await supabase.functions.invoke("super-handler", {
        body: { payment_id: paymentId },
      });

    if (emailError || emailData?.error || !emailData?.success) {
      console.error("Erreur notification :", emailError || emailData);

      alert(
        "Dossier de paiement créé avec succès, mais l'e-mail n'a pas pu être envoyé. Vérifie Resend."
      );
    } else {
      alert(
        "Dossier de paiement créé. Notification e-mail envoyée à l'annonceur."
      );
    }

  } catch (err) {
    alert("Erreur : " + (err.message || "Erreur inconnue"));
  } finally {
    setPaymentBusy(false);
  }
}
  
  

  
async function confirmPayment(item) {
  const isTest = item.is_test === true;

  const message = isTest
    ? "ATTENTION : ceci est un paiement fictif de test. Aucun argent ne sera reçu. Confirmer le test ?"
    : "Confirmer que le paiement réel de " +
      item.amount +
      " " +
      item.currency +
      " a bien été reçu et vérifié ?";

  const confirmed = window.confirm(message);

  if (!confirmed) return;

  setPaymentBusy(true);

  try {
    const { data, error } = await supabase
      .from("partner_payments")
      .update({
        status: "paid",
        received_amount: item.amount,
        paid_at: new Date().toISOString(),
      })
      .eq("id", item.id)
      .eq("status", "pending")
      .eq("is_test", isTest)
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error("Paiement introuvable ou déjà traité.");

    alert(
      isTest
        ? "Paiement fictif confirmé. Aucun revenu réel enregistré."
        : "Paiement réel marqué comme reçu."
    );

    await loadAdminData();
  } catch (err) {
    alert("Erreur : " + (err.message || "Erreur inconnue"));
  } finally {
    setPaymentBusy(false);
  }
}
  
  

  useEffect(() => {
    loadAdminData();
  }, []);

  if (loading) {
    return <div style={styles.page}>Chargement de l'administration...</div>;
  }

  if (!isAdmin) {
    return (
      <div style={styles.page}>
        <h2>HYPERNOVA ADMIN</h2>
        <p>Accès administrateur refusé.</p>
        {error && <p style={styles.error}>{error}</p>}
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <h1>HYPERNOVA ADMIN</h1>
      <p>Gestion des annonceurs et des campagnes.</p>

      {error && <p style={styles.error}>{error}</p>}

      <div style={styles.card}>
  <h2>Revenus réels reçus</h2>

  {Object.entries(paymentStats.real_revenue_by_currency || {}).length === 0 ? (
    <p>Aucun revenu réel enregistré.</p>
  ) : (
    Object.entries(paymentStats.real_revenue_by_currency || {}).map(
      ([currency, total]) => (
        <p key={currency}>
          {Number(total).toLocaleString("fr-FR")} {currency}
        </p>
      )
    )
  )}

  <p>Paiements fictifs : {paymentStats.test_payments_count}</p>
  <p>Paiements réels en attente : {paymentStats.real_pending_count}</p>
</div>

      <h2>Annonceurs ({advertisers.length})</h2>
      {advertisers.map((item) => (
        <div key={item.id} style={styles.card}>
          <strong>{item.company_name}</strong>
          <p>{item.contact_email}</p>
          <p>Statut : {item.status}</p>

          {item.status === "pending" && (
            <>
              <button
                style={styles.approve}
                onClick={() =>
                  updateStatus("advertisers", item.id, "approved")
                }
              >
                Approuver
              </button>
              <button
                style={styles.reject}
                onClick={() =>
                  updateStatus("advertisers", item.id, "rejected")
                }
              >
                Refuser
              </button>
            </>
          )}
        </div>
      ))}

      <h2>Campagnes ({campaigns.length})</h2>
      {campaigns.map((item) => (
        <div key={item.id} style={styles.card}>
          <strong>{item.title}</strong>
          <p>{item.description}</p>
          <p>Budget : {item.budget} {item.currency}</p>
          <p>Statut : {item.status}</p>

          {item.status === "pending_review" && (
            <>
              <button
                style={styles.approve}
                onClick={() =>
                  updateStatus("partner_campaigns", item.id, "approved")
                }
              >
                Approuver
              </button>
              <button
                style={styles.reject}
                onClick={() =>
                  updateStatus("partner_campaigns", item.id, "rejected")
                }
              >
                Refuser
              </button>
            </>
          )}
        </div>
      ))}

            <h2>Créer un dossier de paiement</h2>

      <form onSubmit={createPayment} style={styles.card}>
        <label>Campagne approuvée</label>
        <select
          value={selectedCampaignId}
          onChange={(e) => setSelectedCampaignId(e.target.value)}
          required
        >
          <option value="">Choisir une campagne</option>
          {campaigns
            .filter((item) => item.status === "approved")
            .map((item) => (
              <option key={item.id} value={item.id}>
                {item.title || item.id}
              </option>
            ))}
        </select>

        <label>Montant à payer</label>
        <input
          type="number"
          min="0.01"
          step="0.01"
          value={paymentAmount}
          onChange={(e) => setPaymentAmount(e.target.value)}
          required
        />

        <label>Devise</label>
        <input
          value={paymentCurrency}
          onChange={(e) => setPaymentCurrency(e.target.value)}
          required
        />

        <label>Moyen de paiement</label>
        <input
          value={paymentProvider}
          onChange={(e) => setPaymentProvider(e.target.value)}
          placeholder="Mobile Money ou USDT"
        />

        <label>Référence de paiement</label>
        <input
          value={paymentReference}
          onChange={(e) => setPaymentReference(e.target.value)}
          placeholder="Référence facultative"
        />

        <button type="submit" disabled={paymentBusy}>
          {paymentBusy ? "Création..." : "Créer le dossier de paiement"}
        </button>
            </form>

      <form onSubmit={createTestPayment} style={styles.card}>
        <p>MODE TEST — Aucun argent réel ne sera reçu.</p>
        <button type="submit" disabled={paymentBusy}>
          {paymentBusy ? "Création..." : "Créer un paiement fictif"}
        </button>
      </form>

      <h2>Paiements ({payments.length})</h2>

      {payments.length === 0 && <p>Aucun paiement enregistré.</p>}

      {payments.map((item) => (
        <div key={item.id} style={styles.card}>
          <p>Campagne : {item.campaign_id}</p>
          <p>Montant : {item.amount} {item.currency}</p>
          <p>Reçu : {item.received_amount ?? "Non renseigné"}</p>
          <p>
  Type : {item.is_test ? "PAIEMENT FICTIF — TEST" : "PAIEMENT RÉEL"}
</p>
<p>Statut : {item.status}</p>
          <p>
            Référence : {item.payment_reference || item.payment_provider || "Non renseignée"}
          </p>
          <p>
            Reçu le : {item.paid_at
              ? new Date(item.paid_at).toLocaleString("fr-FR")
              : "Non reçu"}
          </p>

          {item.status === "pending" && (
            <button
              style={styles.approve}
              onClick={() => confirmPayment(item)}
              disabled={paymentBusy}
            >
              Confirmer la réception
            </button>
          )}
        </div>
      ))}
            
    </div>
  );
}

const styles = {
  page: {
    background: "#080b16",
    color: "#ffffff",
    minHeight: "100vh",
    padding: 20,
    fontFamily: "Arial, sans-serif",
  },
  card: {
    background: "#141b2d",
    border: "1px solid #263653",
    borderRadius: 10,
    padding: 15,
    marginBottom: 12,
  },
  button: {
    background: "#2563eb",
    color: "white",
    padding: 12,
    border: 0,
    borderRadius: 7,
    marginBottom: 15,
  },
  approve: {
    background: "#15803d",
    color: "white",
    padding: 10,
    border: 0,
    borderRadius: 6,
    marginRight: 8,
    marginBottom: 5,
  },
  reject: {
    background: "#b91c1c",
    color: "white",
    padding: 10,
    border: 0,
    borderRadius: 6,
    marginBottom: 5,
  },
  error: {
    color: "#f87171",
  },
};

    
