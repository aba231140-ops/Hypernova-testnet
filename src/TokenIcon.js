import React, { useState } from "react";
import { Image, Text, View } from "react-native";

const LOGOS = {
  ethereum: "https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/info/logo.png",
  bnb: "https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/smartchain/info/logo.png",
  polygon: "https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/polygon/info/logo.png",
  arbitrum: "https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/arbitrum/info/logo.png",
};

function getLogo(symbol, chainId) {
  const normalized = String(symbol || "").toUpperCase();
  const id = Number(chainId);

  if (normalized === "HNOVA" || normalized === "HN-USDT") return null;
  if (id === 97 || normalized === "BNB" || normalized === "TBNB") return LOGOS.bnb;
  if (id === 11155111 || normalized === "ETH") return LOGOS.ethereum;
  if (id === 80002 || normalized === "POL") return LOGOS.polygon;
  if (id === 421614) return LOGOS.arbitrum;

  return null;
}

export default function TokenIcon({ symbol, chainId, size = 36 }) {
  const [failed, setFailed] = useState(false);
  const logo = getLogo(symbol, chainId);
  const normalized = String(symbol || "TOKEN").toUpperCase();

  const mark =
    normalized === "HN-USDT" || normalized === "HNOVA"
      ? "HN"
      : normalized === "HYPE"
        ? "H"
        : normalized.slice(0, 1);

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: normalized.startsWith("HN") ? "#123C63" : "#17263B",
        borderWidth: 1,
        borderColor: "#38516F",
        flexShrink: 0,
      }}
    >
      {logo && !failed ? (
        <Image
          source={{ uri: logo }}
          style={{ width: size, height: size }}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <Text
          style={{
            color: normalized.startsWith("HN") ? "#67D5FF" : "#DCEBFF",
            fontSize: mark.length > 1 ? size * 0.34 : size * 0.48,
            fontWeight: "900",
          }}
        >
          {mark}
        </Text>
      )}
    </View>
  );
            }
