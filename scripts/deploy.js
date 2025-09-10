// scripts/deploy.js

const hre = require("hardhat");

async function main() {
  console.log("🚀 Starting deployment...");

  const [deployer] = await hre.ethers.getSigners();
  console.log("📌 Deploying contract with account:", deployer.address);
  console.log("💰 Account balance:", (await deployer.getBalance()).toString());

  const NFTCollection = await hre.ethers.getContractFactory("NFTCollection");
  const nftCollection = await NFTCollection.deploy();
  await nftCollection.deployed();

  console.log("✅ NFTCollection deployed to:", nftCollection.address);
  console.log("📋 Contract name:", await nftCollection.name());
  console.log("🔤 Contract symbol:", await nftCollection.symbol());
  console.log("👑 Contract owner:", await nftCollection.owner());
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("❌ Error in deployment:", error);
    process.exit(1);
  });
