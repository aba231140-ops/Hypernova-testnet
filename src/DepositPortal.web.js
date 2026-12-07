
import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet
} from "react-native";

export default function DepositPortal({
  address,
  isConnected,
  activeNetwork,
  networks,
  onSelectNetwork
}) {
  const [status, setStatus] = useState("");

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(address);
      setStatus("Adresse copiée avec succès.");
    } catch (error) {
      setStatus("Sélectionne l'adresse pour la copier.");
    }
  }

  if (!isConnected || !address) {
    return (
      <View style={s.panel}>
        <Text style={s.title}>HYPERNOVA DEPOSIT</Text>
        <Text style={s.text}>
          Connecte ton portefeuille pour recevoir des fonds.
        </Text>
      </View>
    );
  }

  return (
    <View style={s.panel}>
      <Text style={s.title}>RECEVOIR DES CRYPTOMONNAIES</Text>

      <Text style={s.text}>
        Choisis le réseau utilisé pour ton dépôt.
      </Text>

      {networks.map(item => (
        <TouchableOpacity
          key={item.id}
          style={[
            s.network,
            activeNetwork.id === item.id && s.selected
          ]}
          onPress={() => onSelectNetwork(item.id)}
        >
          <Text style={s.white}>{item.name}</Text>
          <Text style={s.text}>
            {item.nativeCurrency.symbol} · Chain ID {item.id}
            {activeNetwork.id === item.id ? " · ACTIF" : ""}
          </Text>
        </TouchableOpacity>
      ))}

      <Text style={s.label}>ADRESSE DE RÉCEPTION</Text>

      <Text selectable style={s.address}>
        {address}
      </Text>

      <TouchableOpacity
        style={s.button}
        onPress={copyAddress}
      >
        <Text style={s.white}>COPIER MON ADRESSE</Text>
      </TouchableOpacity>

      {status ? (
        <Text style={s.success}>{status}</Text>
      ) : null}

      <Text style={s.warning}>
        Attention : envoie uniquement des actifs compatibles
        avec le réseau sélectionné. Un mauvais réseau peut
        entraîner une perte des fonds.
      </Text>

      <Text style={s.text}>
        Tes fonds arrivent directement dans ton portefeuille.
        HYPERNOVA ne détient jamais tes clés privées.
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  panel: {
    backgroundColor: "#0D172A",
    borderColor: "#1B3554",
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginTop: 12
  },
  title: {
    color: "#00D5FF",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 12
  },
  text: {
    color: "#A9B8CE",
    fontSize: 12,
    lineHeight: 19,
    marginBottom: 10
  },
  label: {
    color: "#00D5FF",
    fontWeight: "800",
    marginTop: 15,
    marginBottom: 8
  },
  network: {
    backgroundColor: "#142238",
    padding: 12,
    borderRadius: 9,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#263D5A"
  },
  selected: {
    borderColor: "#00D5FF"
  },
  white: {
    color: "#FFFFFF",
    fontWeight: "700"
  },
  address: {
    color: "#FFFFFF",
    backgroundColor: "#142238",
    padding: 12,
    borderRadius: 9,
    fontSize: 12
  },
  button: {
    backgroundColor: "#075B91",
    padding: 14,
    borderRadius: 10,
    alignItems: "center",
    marginVertical: 12
  },
  success: {
    color: "#66E3A1",
    marginBottom: 10
  },
  warning: {
    color: "#FFC36B",
    backgroundColor: "#352719",
    padding: 12,
    borderRadius: 9,
    lineHeight: 19,
    marginVertical: 12,
    fontSize: 12
  }
});

        
