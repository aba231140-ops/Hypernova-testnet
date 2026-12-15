
import { NETWORKS } from "./networks";
import deployedHyperEvm from "./deployedTokens/hyperevm-testnet-998.json";

// Les contrats vérifiés seront ajoutés ici.
// Ne pas ajouter une adresse sans vérifier le réseau
// et le contrat officiel du token.

export const TOKEN_REGISTRY = {
    hyperevm: Object.entries(deployedHyperEvm.tokens || deployedHyperEvm || {}).map(
    ([symbol, entry]) => {
      const tokenData = typeof entry === "string"
        ? { address: entry }
        : entry || {};

      const address = tokenData.address || "";
      const deploymentBlock = Number(tokenData.deploymentBlock);

      const validDeploymentBlock =
        Number.isSafeInteger(deploymentBlock) &&
        deploymentBlock >= 1
          ? deploymentBlock
          : null;

      return {
        name:
          symbol === "HNOVA" ? "HYPERNOVA" :
          symbol === "HN-USDT" ? "HYPERNOVA USD" :
          "HYPERNOVA ETH",
        symbol,
          decimals: Number(tokenData.decimals ?? 18),
        address,
        deploymentBlock: validDeploymentBlock,
        verified:
          tokenData.verified === true &&
          /^0x[a-fA-F0-9]{40}$/.test(address) &&
          validDeploymentBlock !== null
      };
    }
  ),
  ethereum: [],
  bnb: [],
  polygon: [],
  arbitrum: []
};

export function getTokens(networkKey) {
  return TOKEN_REGISTRY[networkKey] || [];
}

export function isValidTokenAddress(address) {
  return /^0x[a-fA-F0-9]{40}$/.test(address);
}

export function addToken(networkKey, token) {
  if (!NETWORKS[networkKey]) {
    throw new Error("Réseau non pris en charge.");
  }

  if (!token || !isValidTokenAddress(token.address)) {
    throw new Error("Adresse de token invalide.");
  }

  const list = TOKEN_REGISTRY[networkKey];

  const exists = list.some(
    item =>
      item.address.toLowerCase() ===
      token.address.toLowerCase()
  );

  if (exists) {
    throw new Error("Ce token est déjà enregistré.");
  }

  const newToken = {
    ...token,
    address: token.address,
    verified: false
  };

  delete newToken.verified;

  list.push({
    ...newToken,
    verified: false
  });

  return list;
}
