import { HardhatUserConfig, task } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import "@nomicfoundation/hardhat-verify";
import * as dotenv from "dotenv";

dotenv.config();

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: { optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    localhost: { url: "http://127.0.0.1:8545" },
    sepolia: {
      url: process.env.RPC_URL || "",
      accounts: (() => {
        const many = process.env.PRIVATE_KEYS?.split(",").map(s => s.trim()).filter(Boolean);
        if (many && many.length) return many;
        return process.env.PRIVATE_KEY ? [process.env.PRIVATE_KEY] : [];
      })(),
      chainId: 11155111,
    },
  },
  etherscan: { apiKey: process.env.ETHERSCAN_API_KEY || "" },
};

export default config;

/* -----------------
   Custom Tasks
------------------ */


/* ---------- Helpers ---------- */

// pick signer by index (defaults to 0)
async function pickSigner(hre: any, from?: string) {
  const signers = await hre.ethers.getSigners();
  const i = from ? Number(from) : 0;
  if (Number.isNaN(i) || i < 0 || i >= signers.length) {
    throw new Error(`Invalid --from index ${from}. Have ${signers.length} signers.`);
  }
  return signers[i];
}

// extract txId from Submit event logs
async function getSubmitTxId(ms: any, rc: any): Promise<string> {
  if (!rc) return "(replaced/unknown)";
  for (const log of rc.logs ?? []) {
    try {
      const parsed = ms.interface.parseLog(log);
      if (parsed?.name === "Submit") return parsed.args[0].toString();
    } catch {}
  }
  return "(unknown)";
}

/* ---------- Read-only (no signer switch needed) ---------- */

// status
task("status", "Show multisig status")
  .addParam("addr", "Multisig address")
  .setAction(async ({ addr }, hre) => {
    const ms = await hre.ethers.getContractAt("MiniMultiSig", addr);
    const [owners, thr, txCount, balance] = await Promise.all([
      ms.getOwners(),
      ms.threshold(),
      ms.getTransactionCount(),
      hre.ethers.provider.getBalance(addr),
    ]);
    console.log({
      addr,
      balance: hre.ethers.formatEther(balance) + " ETH",
      owners,
      threshold: thr.toString(),
      txCount: txCount.toString(),
    });
  });

// view a single tx
task("viewtx", "View a specific multisig transaction")
  .addParam("addr", "Multisig address")
  .addParam("id", "Transaction ID")
  .setAction(async ({ addr, id }, hre) => {
    const ms = await hre.ethers.getContractAt("MiniMultiSig", addr);
    const [owners, thr, t] = await Promise.all([
      ms.getOwners(),
      ms.threshold(),
      ms.getTransaction(id),
    ]);
    const confirmations: Record<string, boolean> = {};
    for (const o of owners) confirmations[o] = await ms.approved(id, o);
    console.log({
      addr,
      txId: id,
      to: t.to,
      valueEth: hre.ethers.formatEther(t.value),
      executed: t.executed,
      numConfirmations: t.numConfirmations.toString(),
      data: t.data === "0x" ? "(none)" : t.data,
      confirmations,
      threshold: thr.toString(),
    });
  });

/* ---------- Write ops with --from support ---------- */

// fund (1 ETH) from a chosen signer (default owner[0])
task("fund", "Fund the multisig with 1 ETH")
  .addParam("addr", "Multisig address")
  .addOptionalParam("from", "Signer index to send from (default 0)")
  .setAction(async ({ addr, from }, hre) => {
    const signer = await pickSigner(hre, from);
    const tx = await signer.sendTransaction({ to: addr, value: hre.ethers.parseEther("1") });
    const rc = await tx.wait();
    if (!rc) return console.log("⚠️ tx replaced/cancelled before mining.");
    console.log(`Funded 1 ETH from owner[${from ?? 0}] ${signer.address}. txHash=${rc.hash}`);
  });

// submit ETH transfer
task("submitEth", "Propose an ETH transfer via multisig")
  .addParam("addr", "Multisig address")
  .addParam("to", "Recipient address")
  .addParam("amount", "Amount in ETH (e.g. 0.05)")
  .addOptionalParam("from", "Signer index to submit from (default 0)")
  .setAction(async ({ addr, to, amount, from }, hre) => {
    const signer = await pickSigner(hre, from);
    const ms = await hre.ethers.getContractAt("MiniMultiSig", addr, signer);
    const tx = await ms.submit(to, hre.ethers.parseEther(amount), "0x");
    const rc = await tx.wait();
    if (!rc) return console.log("⚠️ tx replaced/cancelled before mining.");
    const txId = await getSubmitTxId(ms, rc);
    console.log(`Submitted ETH transfer by owner[${from ?? 0}] ${signer.address}. txHash=${rc.hash} txId=${txId}`);
  });

// submit ERC-20 transfer (human units; auto-decimals unless provided)
task("submitErc20", "Propose an ERC-20 transfer")
  .addParam("addr", "Multisig address")
  .addParam("token", "ERC-20 token address")
  .addParam("to", "Recipient address")
  .addParam("amount", "Amount in human units (e.g. 100.5)")
  .addOptionalParam("decimals", "Token decimals (auto-detect if omitted)")
  .addOptionalParam("from", "Signer index to submit from (default 0)")
  .setAction(async ({ addr, token, to, amount, decimals, from }, hre) => {
    const signer = await pickSigner(hre, from);
    const ms = await hre.ethers.getContractAt("MiniMultiSig", addr, signer);

    let dec = decimals ? Number(decimals) : undefined;
    if (dec === undefined) {
      try {
        const erc20Abi = ["function decimals() view returns (uint8)"];
        const erc20 = new hre.ethers.Contract(token, erc20Abi, hre.ethers.provider);
        dec = await erc20.decimals();
      } catch { dec = 18; }
    }

    const amountRaw = hre.ethers.parseUnits(amount, dec!);
    const iface = new hre.ethers.Interface([
      "function transfer(address to, uint256 amount) returns (bool)",
    ]);
    const data = iface.encodeFunctionData("transfer", [to, amountRaw]);

    const tx = await ms.submit(token, 0n, data);
    const rc = await tx.wait();
    if (!rc) return console.log("⚠️ tx replaced/cancelled before mining.");
    const txId = await getSubmitTxId(ms, rc);
    console.log(`Submitted ERC20 by owner[${from ?? 0}] ${signer.address}. txHash=${rc.hash} txId=${txId} decimals=${dec}`);
  });

// confirm
task("confirmTx", "Confirm a multisig transaction")
  .addParam("addr", "Multisig address")
  .addParam("id", "Transaction ID")
  .addOptionalParam("from", "Signer index to confirm from (default 1)")
  .setAction(async ({ addr, id, from }, hre) => {
    const signer = await pickSigner(hre, from ?? "1"); // default second owner to help 2-of-3
    const ms = await hre.ethers.getContractAt("MiniMultiSig", addr, signer);
    const rc = await (await ms.confirm(BigInt(id))).wait();
    if (!rc) return console.log("⚠️ tx replaced/cancelled before mining.");
    console.log(`Confirmed tx ${id} by owner[${from ?? 1}] ${signer.address}. txHash=${rc.hash}`);
  });

// revoke
task("revokeTx", "Revoke your confirmation")
  .addParam("addr", "Multisig address")
  .addParam("id", "Transaction ID")
  .addOptionalParam("from", "Signer index to revoke from (default 1)")
  .setAction(async ({ addr, id, from }, hre) => {
    const signer = await pickSigner(hre, from ?? "1");
    const ms = await hre.ethers.getContractAt("MiniMultiSig", addr, signer);
    const rc = await (await ms.revoke(BigInt(id))).wait();
    if (!rc) return console.log("⚠️ tx replaced/cancelled before mining.");
    console.log(`Revoked tx ${id} by owner[${from ?? 1}] ${signer.address}. txHash=${rc.hash}`);
  });

// execute
task("executeTx", "Execute a confirmed transaction")
  .addParam("addr", "Multisig address")
  .addParam("id", "Transaction ID")
  .addOptionalParam("from", "Signer index to execute from (default 0)")
  .setAction(async ({ addr, id, from }, hre) => {
    const signer = await pickSigner(hre, from);
    const ms = await hre.ethers.getContractAt("MiniMultiSig", addr, signer);
    const rc = await (await ms.execute(BigInt(id))).wait();
    if (!rc) return console.log("⚠️ tx replaced/cancelled before mining.");
    console.log(`Executed tx ${id} by owner[${from ?? 0}] ${signer.address}. txHash=${rc.hash}`);
  });



/* ---------------------------
   Deploy tasks
---------------------------- */

// Deploy on localhost using built-in signers
task("deploy:local", "Deploy MiniMultiSig using local signers")
  .addOptionalParam("owners", "Comma-separated signer indexes (e.g. 0,1,2). Defaults to 0,1,2")
  .addOptionalParam("threshold", "Required confirmations, default 2")
  .setAction(async ({ owners, threshold }, hre) => {
    const signers = await hre.ethers.getSigners();
    const idxs = (owners ? owners.split(",").map((s: string) => Number(s.trim())) : [0, 1, 2]);
    const ownerAddrs = idxs.map((i: number) => {
      if (Number.isNaN(i) || i < 0 || i >= signers.length) {
        throw new Error(`Bad owner index ${i}. Have ${signers.length} signers.`);
      }
      return signers[i].address;
    });
    const thr = threshold ? Number(threshold) : 2;
    if (!(thr > 0 && thr <= ownerAddrs.length)) {
      throw new Error(`Threshold must be 1..${ownerAddrs.length}`);
    }

    const F = await hre.ethers.getContractFactory("MiniMultiSig");
    const ms = await F.deploy(ownerAddrs, thr);
    await ms.waitForDeployment();

    const addr = await ms.getAddress();
    console.log("MiniMultiSig (local) deployed:", addr);
    console.log("Owners:", ownerAddrs);
    console.log("Threshold:", thr);
  });

// Deploy using .env (for Sepolia/Mainnet)
task("deploy:ms", "Deploy MiniMultiSig using OWNERS/THRESHOLD from .env")
  .setAction(async (_, hre) => {
    const ownersEnv = process.env.OWNERS;
    if (!ownersEnv) throw new Error("OWNERS env var missing (JSON array of addresses).");
    let owners: string[];
    try {
      owners = JSON.parse(ownersEnv);
      if (!Array.isArray(owners) || owners.length === 0) throw new Error();
    } catch {
      throw new Error("OWNERS must be a valid non-empty JSON array of addresses.");
    }
    const threshold = Number(process.env.THRESHOLD || 2);
    if (!(threshold > 0 && threshold <= owners.length)) {
      throw new Error(`THRESHOLD must be 1..${owners.length}`);
    }

    const F = await hre.ethers.getContractFactory("MiniMultiSig");
    const ms = await F.deploy(owners, threshold);
    await ms.waitForDeployment();

    const addr = await ms.getAddress();
    console.log("MiniMultiSig deployed:", addr);
    console.log("Owners:", owners);
    console.log("Threshold:", threshold);

    // Optional: Etherscan verify right after deploy (if api key set)
    if (hre.network.name !== "localhost" && (hre.config.etherscan?.apiKey || process.env.ETHERSCAN_API_KEY)) {
      console.log("Verifying on Etherscan...");
      try {
        await hre.run("verify:verify", {
          address: addr,
          constructorArguments: [owners, threshold],
          contract: "contracts/MiniMultiSig.sol:MiniMultiSig",
        });
        console.log("Verified:", addr);
      } catch (e: any) {
        console.log("Verify step skipped/failed:", e?.message || e);
      }
    }
  });