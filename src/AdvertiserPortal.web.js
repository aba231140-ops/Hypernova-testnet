
import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet
} from "react-native";
import { supabase } from "./supabase";

export default function AdvertiserPortal() {
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState(null);
  const [advertiser, setAdvertiser] = useState(null);
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [packageName, setPackageName] = useState("Standard");
  const [budget, setBudget] = useState("");
  const [campaigns, setCampaigns] = useState([]);
  const [payments, setPayments] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    initialize();
  }, []);

  async function initialize() {
    setLoading(true);
    setMessage("");

    try {
      const { data, error } = await supabase.auth.getUser();

      if (error) throw error;

      const user = data?.user;

      if (!user) {
        setMessage(
          "Connecte ton wallet et synchronise ton profil dans HYPERNOVA avant de continuer."
        );
        return;
      }

      setUserId(user.id);
      setEmail(user.email || "");

      const { data: profile, error: profileError } =
        await supabase
          .from("advertisers")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle();

      if (profileError) throw profileError;

      setAdvertiser(profile);

      if (profile) {
        await loadCampaigns(profile.id);
      }
    } catch (error) {
      setMessage(
        "Erreur de chargement : " +
        (error.message || String(error))
      );
    } finally {
      setLoading(false);
    }
  }

  async function loadCampaigns(id) {
    const { data, error } = await supabase
      .from("partner_campaigns")
      .select("*")
      .eq("advertiser_id", id)
      .order("created_at", { ascending: false });

    if (error) throw error;

    setCampaigns(data || []);

    const campaignIds = (data || []).map(item => item.id);

    if (campaignIds.length === 0) {
      setPayments([]);
      return;
    }

    const { data: paymentData, error: paymentError } =
      await supabase
        .from("partner_payments")
        .select("*")
        .in("campaign_id", campaignIds)
        .order("created_at", { ascending: false });

    if (paymentError) throw paymentError;

    setPayments(paymentData || []);
  }

  async function registerAdvertiser() {
    if (!userId) return;

    if (!company.trim()) {
      setMessage("Entre le nom de ton entreprise.");
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      const { data, error } = await supabase
        .from("advertisers")
        .insert({
  user_id: userId,
  company_name: company.trim(),
  contact_email: email.trim() || null,
  status: "pending"
})
        .select("*")
        .single();

      if (error) throw error;

      setAdvertiser(data);

      setMessage(
        "Demande envoyée. Ton compte annonceur attend la validation de HYPERNOVA."
      );
    } catch (error) {
      setMessage(
        "Inscription impossible : " +
        (error.message || String(error))
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitCampaign() {
    if (!userId || !advertiser) return;

    if (!title.trim() || !description.trim() || !url.trim()) {
      setMessage("Remplis le titre, la description et le lien du projet.");
      return;
    }

    let validUrl;

    try {
      validUrl = new URL(url.trim());

      if (validUrl.protocol !== "https:") {
        throw new Error("HTTPS obligatoire.");
      }
    } catch {
      setMessage("Entre une adresse Internet valide commençant par https://");
      return;
    }

    const amount = Number(budget);

    if (!Number.isFinite(amount) || amount <= 0) {
      setMessage("Entre un budget supérieur à zéro.");
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      const { error } = await supabase
        .from("partner_campaigns")
        .insert({
          advertiser_id: advertiser.id,
          title: title.trim(),
          description: description.trim(),
          destination_url: validUrl.href,
          package_name: packageName,
          budget: amount,
          currency: "USD",
          status: "pending_review"
        });

      if (error) throw error;

      setTitle("");
      setDescription("");
      setUrl("");
      setBudget("");

      await loadCampaigns(advertiser.id);

      setMessage(
        "Campagne envoyée. Elle attend la validation de l'administrateur."
      );
    } catch (error) {
      setMessage(
        "Envoi impossible : " +
        (error.message || String(error))
      );
    } finally {
      setBusy(false);
    }
  }

  function field(label, value, setter, placeholder, multiline = false) {
    return (
      <View style={st.field}>
        <Text style={st.label}>{label}</Text>
        <TextInput
          value={value}
          onChangeText={setter}
          placeholder={placeholder}
          placeholderTextColor="#71819B"
          multiline={multiline}
          style={[
            st.input,
            multiline && st.multiline
          ]}
        />
      </View>
    );
  }

  function button(label, callback) {
    return (
      <TouchableOpacity
        style={[st.button, busy && st.disabled]}
        onPress={callback}
        disabled={busy}
      >
        <Text style={st.buttonText}>
          {busy ? "TRAITEMENT..." : label}
        </Text>
      </TouchableOpacity>
    );
  }

  if (loading) {
    return (
      <View style={st.panel}>
        <ActivityIndicator color="#00D5FF" />
        <Text style={st.text}>Chargement du portail annonceurs...</Text>
      </View>
    );
  }

  if (!userId) {
    return (
      <View style={st.panel}>
        <Text style={st.heading}>PORTAIL ANNONCEURS</Text>
        <Text style={st.text}>{message}</Text>
        {button("RÉESSAYER", initialize)}
      </View>
    );
  }

  return (
    <View style={st.panel}>
      <Text style={st.heading}>HYPERNOVA PARTNERS</Text>
      <Text style={st.text}>
        Espace officiel des partenaires et annonceurs.
      </Text>

      {message ? (
        <Text style={st.notice}>{message}</Text>
      ) : null}

      {!advertiser ? (
        <>
          <Text style={st.section}>INSCRIPTION ANNONCEUR</Text>

          {field(
            "Nom de l'entreprise ou du projet",
            company,
            setCompany,
            "Exemple : Mon entreprise"
          )}

          {field(
            "Adresse e-mail de contact",
            email,
            setEmail,
            "contact@entreprise.com"
          )}

          {button("ENVOYER MA DEMANDE", registerAdvertiser)}

          <Text style={st.small}>
            Ton inscription sera vérifiée manuellement.
            Aucun paiement n'est demandé ici.
          </Text>
        </>
      ) : (
        <>
          <Text style={st.section}>MON COMPTE ANNONCEUR</Text>

          <Text style={st.text}>
            Entreprise : {advertiser.company_name}
          </Text>

          <Text style={st.text}>
            Statut : {advertiser.status === "approved"
              ? "Approuvé"
              : advertiser.status === "rejected"
                ? "Refusé"
                : "En attente de validation"}
          </Text>

          {advertiser.status === "approved" ? (
            <>
              <Text style={st.section}>SOUMETTRE UNE CAMPAGNE</Text>

              {field("Titre de la campagne", title, setTitle, "Nom de la publicité")}

              {field(
                "Description",
                description,
                setDescription,
                "Présente ton projet...",
                true
              )}

              {field(
                "Lien HTTPS du projet",
                url,
                setUrl,
                "https://exemple.com"
              )}

              {field(
                "Budget demandé en USD",
                budget,
                setBudget,
                "Exemple : 100"
              )}

              <Text style={st.label}>Formule souhaitée</Text>

              <View style={st.choices}>
                {["Standard", "Premium", "Partenaire"].map(item => (
                  <TouchableOpacity
                    key={item}
                    onPress={() => setPackageName(item)}
                    style={[
                      st.choice,
                      packageName === item && st.choiceActive
                    ]}
                  >
                    <Text style={st.buttonText}>{item}</Text>
                  </TouchableOpacity>
                ))}
              </View>

<Text style={st.section}>MODALITÉS DE PAIEMENT</Text>

<Text style={st.notice}>
  • Soumission de campagne gratuite.

  {"\n"}• Chaque campagne est examinée et approuvée manuellement par HYPERNOVA.

  {"\n"}• Après approbation, le tarif définitif est communiqué selon la formule choisie : Standard, Premium ou Partenaire.

  {"\n"}• Paiement par Mobile Money ou USDT, selon les moyens officiellement disponibles.

  {"\n"}• L'annonceur transmet sa référence ou son justificatif. HYPERNOVA vérifie la réception effective des fonds.

  {"\n"}• La campagne est publiée uniquement après confirmation du paiement et validation finale.

  {"\n"}• Le statut du paiement et sa date de réception sont consultables dans le portail annonceur.

  {"\n"}Important : ne payez jamais à un numéro ou une adresse qui n'a pas été officiellement communiqué par HYPERNOVA.
</Text>
       
              {button("SOUMETTRE MA CAMPAGNE", submitCampaign)}
            </>
          ) : (
            <Text style={st.notice}>
              Tu pourras soumettre une campagne après validation
              de ton compte par l'administrateur HYPERNOVA.
            </Text>
          )}

          <Text style={st.section}>MES CAMPAGNES</Text>

          {campaigns.length === 0 ? (
            <Text style={st.text}>Aucune campagne pour le moment.</Text>
          ) : (
            campaigns.map(item => (
              <View key={item.id} style={st.campaign}>
                <Text style={st.campaignTitle}>{item.title}</Text>
                <Text style={st.text}>Statut : {item.status}</Text>
                <Text style={st.text}>
                  Budget : {item.budget} {item.currency}
                </Text>
              </View>
            ))
          )}

          <Text style={st.section}>SUIVI DES PAIEMENTS</Text>

          {payments.length === 0 ? (
            <Text style={st.text}>
              Aucun paiement enregistré.
            </Text>
          ) : (
            payments.map(item => (
              <View key={item.id} style={st.campaign}>
                <Text style={st.text}>
                  {item.amount} {item.currency} · {item.status}
                </Text>
              </View>
            ))
          )}

          <Text style={st.small}>
            Les paiements sont suivis séparément des fonds
            blockchain des utilisateurs.
          </Text>

          <TouchableOpacity
            style={st.refresh}
            onPress={() => loadCampaigns(advertiser.id)}
          >
            <Text style={st.buttonText}>ACTUALISER</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  panel: {
    backgroundColor: "#111B32",
    borderWidth: 1,
    borderColor: "#20385C",
    borderRadius: 15,
    padding: 17,
    marginBottom: 14
  },
  heading: {
    color: "#00D5FF",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 10
  },
  section: {
    color: "#00D5FF",
    fontSize: 13,
    fontWeight: "900",
    marginTop: 22,
    marginBottom: 10
  },
  text: {
    color: "#FFFFFF",
    fontSize: 12,
    lineHeight: 19,
    marginVertical: 4
  },
  small: {
    color: "#9AAAC5",
    fontSize: 11,
    lineHeight: 18,
    marginTop: 12
  },
  notice: {
    color: "#FFCA76",
    fontSize: 12,
    lineHeight: 19,
    marginTop: 12
  },
  field: {
    marginTop: 12
  },
  label: {
    color: "#9AAAC5",
    fontSize: 12,
    marginBottom: 6
  },
  input: {
    backgroundColor: "#071126",
    color: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#34445E",
    borderRadius: 9,
    padding: 12,
    fontSize: 13
  },
  multiline: {
    minHeight: 85,
    textAlignVertical: "top"
  },
  button: {
    backgroundColor: "#087DCE",
    padding: 13,
    borderRadius: 10,
    marginTop: 15
  },
  disabled: {
    opacity: 0.5
  },
  buttonText: {
    color: "#FFFFFF",
    textAlign: "center",
    fontWeight: "900",
    fontSize: 11
  },
  choices: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    marginTop: 8
  },
  choice: {
    backgroundColor: "#34445E",
    borderRadius: 8,
    padding: 10
  },
  choiceActive: {
    backgroundColor: "#075B91",
    borderWidth: 1,
    borderColor: "#00D5FF"
  },
  campaign: {
    borderBottomWidth: 1,
    borderBottomColor: "#24334D",
    paddingVertical: 10
  },
  campaignTitle: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900"
  },
  refresh: {
    backgroundColor: "#34445E",
    padding: 12,
    borderRadius: 9,
    marginTop: 12
  }
});
  
