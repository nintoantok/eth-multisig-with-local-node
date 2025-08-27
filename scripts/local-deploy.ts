import { ethers } from "hardhat";
async function main() {
  const signers = await ethers.getSigners();
  const owners = [signers[0].address, signers[1].address, signers[2].address];
  const threshold = 2;
  const F = await ethers.getContractFactory("MiniMultiSig");
  const ms = await F.deploy(owners, threshold);
  await ms.waitForDeployment();
  console.log("MiniMultiSig (local) deployed:", await ms.getAddress());
  console.log("Owners:", owners);
  console.log("Threshold:", threshold);
}
main().catch((e)=>{ console.error(e); process.exit(1); });
