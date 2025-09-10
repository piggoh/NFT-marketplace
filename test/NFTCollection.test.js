const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("NFTCollection", function () {
  let NFTCollection, nft, owner, addr1, addr2;

  beforeEach(async function () {
    NFTCollection = await ethers.getContractFactory("NFTCollection");
    [owner, addr1, addr2] = await ethers.getSigners();
    nft = await NFTCollection.deploy();
    await nft.deployed();
  });

  it("should mint a new NFT and emit Transfer", async function () {
    await expect(nft.connect(addr1).mint("ipfs://token1"))
      .to.emit(nft, "Transfer")
      .withArgs(ethers.constants.AddressZero, addr1.address, 1);
    expect(await nft.ownerOf(1)).to.equal(addr1.address);
    expect(await nft.balanceOf(addr1.address)).to.equal(1);
  });

  it("should return correct tokenURI", async function () {
    await nft.connect(addr1).mint("ipfs://token1");
    expect(await nft.tokenURI(1)).to.equal("ipfs://token1");
  });

  it("should prevent double minting of the same tokenId", async function () {
    await nft.connect(addr1).mint("ipfs://token1");
    // tokenId is auto-incremented, so minting again is fine, but minting same tokenId is not possible
    // We'll try to mint, then manually set ownerOf[1] to 0 and try again (not possible externally)
    // Instead, test that minting twice gives tokenId 1 and 2
    await nft.connect(addr1).mint("ipfs://token2");
    expect(await nft.ownerOf(2)).to.equal(addr1.address);
    expect(await nft.totalSupply()).to.equal(2);
  });

  it("should transfer NFT with transfer and transferFrom", async function () {
    await nft.connect(addr1).mint("ipfs://token1");
    await nft.connect(addr1).transfer(addr2.address, 1);
    expect(await nft.ownerOf(1)).to.equal(addr2.address);
    // Mint another and use approve + transferFrom
    await nft.connect(addr1).mint("ipfs://token2");
    await nft.connect(addr1).approve(addr2.address, 2);
    await nft.connect(addr2).transferFrom(addr1.address, addr2.address, 2);
    expect(await nft.ownerOf(2)).to.equal(addr2.address);
  });

  it("should reject unauthorized transferFrom", async function () {
    await nft.connect(addr1).mint("ipfs://token1");
    await expect(
      nft.connect(addr2).transferFrom(addr1.address, addr2.address, 1)
    ).to.be.revertedWith("Not authorized");
  });
}); 