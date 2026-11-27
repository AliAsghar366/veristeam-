// Local development chain for end-to-end tests. It mirrors Avalanche Fuji's chain id and EVM target (Cancun) so the same
// wallet/chain configuration code paths run, but it is a local node: no real network, no real assets.
module.exports = {
  networks: {
    hardhat: {
      chainId: 43113,
      hardfork: "cancun",
      blockGasLimit: 15_000_000,
      allowUnlimitedContractSize: false,
      mining: { auto: true, interval: 0 },
      throwOnTransactionFailures: false, // like a public node: a reverting tx is mined with status 0 and returns its hash
      accounts: { count: 10, accountsBalance: "10000000000000000000000" },
    },
  },
};
