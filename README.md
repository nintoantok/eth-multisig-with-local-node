# Mini Multisig (Ethereum) — Hardhat Starter

A tiny N-of-M multisig wallet for Ethereum. Works both locally (no wallet required) and on Sepolia.

## Local run (no wallet needed)

```bash
npm install
npx hardhat node
# in another terminal:
npx hardhat run scripts/local-deploy.ts --network localhost
npx hardhat run scripts/local-fund.ts --network localhost <MS_ADDR>
npx hardhat run scripts/local-submit-eth.ts --network localhost <MS_ADDR>
npx hardhat run scripts/local-confirm-execute.ts --network localhost <MS_ADDR> 0
```

## Sepolia deployment

```bash
cp .env.example .env
# edit with RPC_URL, PRIVATE_KEY, ETHERSCAN_API_KEY, OWNERS, THRESHOLD
npm run build
npm run deploy:sepolia
npm run verify:sepolia -- <DEPLOYED_ADDRESS>
```

## Tests
```bash
npx hardhat test
```
