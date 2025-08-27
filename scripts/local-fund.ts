import { ethers } from "hardhat";
async function main() {
  const [owner0] = await ethers.getSigners();
  const msAddr = process.argv[2];
  if (!msAddr) throw new Error("Usage: <msAddress>");
  const tx = await owner0.sendTransaction({ to: msAddr, value: ethers.parseEther("1") });
  console.log("Funded 1 ETH. Hash:", (await tx.wait())?.hash);
}
main().catch((e)=>{ console.error(e); process.exit(1); });
