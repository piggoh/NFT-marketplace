// Remove the problematic import - we'll use the backend API instead
// import lighthouse from '@lighthouse-web3/sdk';

// const LIGHTHOUSE_API_KEY = 'ab956a03.2b72e1c6747a4a1d894e5807964c3a81'; // Keep for reference
const LIGHTHOUSE_API_KEY = '9a40c77e.64abeffb19ae46d7a221f6218e0f27ea'; // Keep for reference

function showMintProgress(msg, isError = false) {
  const el = document.getElementById('mintProgress');
  if (el) {
    el.textContent = msg;
    el.style.color = isError ? 'red' : 'black';
  }
}

// Helper: Convert ipfs:// to gateway URL
function ipfsToHttp(uri) {
  if (!uri) return '';
  if (uri.startsWith('ipfs://')) {
    return uri.replace('ipfs://', 'https://gateway.lighthouse.storage/ipfs/');
  }
  // If it's just a CID, treat it as ipfs://CID
  if (/^[a-zA-Z0-9]{46,}$/.test(uri)) {
    return 'https://gateway.lighthouse.storage/ipfs/' + uri;
  }
  return uri;
}

// Define handlers at the true top-level scope so they are accessible everywhere
let showDetailModalAfterHide, showUploadSectionAfterHide;
let selectedProject = null; // Move this to top-level scope

window.fetchProjectSupply = async function(projectId) {
  if (!window.ethereum) return { current: 0, max: 0 };
  const provider = new ethers.providers.Web3Provider(window.ethereum);
  const signer = provider.getSigner();
  const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
  const contractABI = [
    { "inputs": [{ "internalType": "uint256", "name": "projectId", "type": "uint256" }], "name": "getProject", "outputs": [
      { "internalType": "address", "name": "creator", "type": "address" },
      { "internalType": "string", "name": "name", "type": "string" },
      { "internalType": "string", "name": "description", "type": "string" },
      { "internalType": "string", "name": "bannerURI", "type": "string" },
      { "internalType": "uint256", "name": "mintPrice", "type": "uint256" },
      { "internalType": "uint256", "name": "maxSupply", "type": "uint256" },
      { "internalType": "uint256", "name": "currentSupply", "type": "uint256" },
      { "internalType": "bool", "name": "exists", "type": "bool" },
      { "internalType": "bool", "name": "isActive", "type": "bool" }
    ], "stateMutability": "view", "type": "function" }
  ];
  const contract = new ethers.Contract(contractAddress, contractABI, signer);
  try {
    const p = await contract.getProject(projectId);
    return { current: Number(p[6]), max: Number(p[5]) };
  } catch {
    return { current: 0, max: 0 };
  }
};
console.log('[DEBUG] window.fetchProjectSupply is now defined:', typeof window.fetchProjectSupply);

// Load and display user's NFTs
async function loadMyNFTs() {
  try {
    console.log('🔍 Loading user NFTs...');
    if (!window.ethereum) {
      console.error('❌ MetaMask not found');
      return;
    }
    const provider = new ethers.providers.Web3Provider(window.ethereum);
    const signer = provider.getSigner();
    const connectedAddress = await signer.getAddress();
    console.log('📋 Connected address:', connectedAddress);
    const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
    // Extended ABI for NFT functions
    const contractABI = [
      {
        "inputs": [],
        "name": "totalSupply",
        "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }],
        "name": "ownerOf",
        "outputs": [{ "internalType": "address", "name": "", "type": "address" }],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }],
        "name": "tokenURI",
        "outputs": [{ "internalType": "string", "name": "", "type": "string" }],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }],
        "name": "isForSale",
        "outputs": [{ "internalType": "bool", "name": "", "type": "bool" }],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }],
        "name": "priceOf",
        "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }],
        "stateMutability": "view",
        "type": "function"
      }
    ];
    const contract = new ethers.Contract(contractAddress, contractABI, signer);
    // Get total supply
    const totalSupply = await contract.totalSupply();
    console.log('📊 Total NFTs minted:', totalSupply.toString());
    const myNFTs = [];
    // Check each token ID to see if it belongs to the connected address
    for (let i = 1; i <= totalSupply; i++) {
      try {
        const owner = await contract.ownerOf(i);
        if (owner.toLowerCase() === connectedAddress.toLowerCase()) {
          console.log(`🎯 Found NFT ${i} owned by user`);
          // Get token URI
          let tokenURI = await contract.tokenURI(i);
          console.log(`📋 Token ${i} URI:`, tokenURI);
          if (!tokenURI.startsWith('ipfs://')) {
            tokenURI = 'ipfs://' + tokenURI;
          }
          // Fetch metadata
          let metadata = null;
          try {
            const metadataURL = ipfsToHttp(tokenURI);
            const response = await fetch(metadataURL);
            const text = await response.text();
            try {
              metadata = JSON.parse(text);
            } catch (jsonErr) {
              metadata = { name: `NFT #${i}`, description: 'Metadata not available', image: '' };
            }
          } catch (e) {
            metadata = { name: `NFT #${i}`, description: 'Metadata not available', image: '' };
          }
          // Fetch listing status ON-CHAIN
          let isForSale = false;
          let price = null;
          try {
            isForSale = await contract.isForSale(i);
            if (isForSale) price = await contract.priceOf(i);
          } catch {}
          myNFTs.push({
            tokenId: i,
            tokenURI: tokenURI,
            metadata: metadata,
            owner: owner,
            isForSale: isForSale,
            price: price
          });
        }
      } catch (error) {
        console.warn(`⚠️ Error checking token ${i}:`, error);
      }
    }
    // Set global reference after population
    window.myNFTs = myNFTs;
    // Display NFTs
    const container = document.getElementById('myNFTsGrid');
    if (!container) return;
    if (myNFTs.length === 0) {
      container.innerHTML = '<div class="col-12"><div class="alert alert-info">You don\'t own any NFTs yet. Create a project and mint some!</div></div>';
      return;
    }
    container.innerHTML = myNFTs.map(nft => {
      return `
        <div class="col-md-6 col-lg-4 mb-4">
          <div class="card h-100 shadow-sm" style="cursor:pointer;" onclick="window.handleWalletNFTClick(${JSON.stringify(nft.tokenId)})">
            <img src="${ipfsToHttp(nft.metadata.image) || 'https://via.placeholder.com/300x200?text=NFT'}" 
                 class="card-img-top" style="height: 200px; object-fit: cover;" 
                 onerror="this.src='https://via.placeholder.com/300x200?text=NFT'">
            <div class="card-body">
              <h5 class="card-title">${nft.metadata.name || `NFT #${nft.tokenId}`}</h5>
              <p class="card-text">${nft.metadata.description || 'No description available'}</p>
              <p class="card-text"><small class="text-muted">Token ID: ${nft.tokenId}</small></p>
              <a href="${ipfsToHttp(nft.tokenURI)}" 
                 target="_blank" class="btn btn-sm btn-outline-primary" onclick="event.stopPropagation();">View Metadata</a>
            </div>
          </div>
        </div>
      `;
    }).join('');
    console.log('✅ NFTs displayed successfully');
  } catch (error) {
    console.error('❌ Error loading NFTs:', error);
    const container = document.getElementById('myNFTsGrid');
    if (container) {
      container.innerHTML = '<div class="col-12"><div class="alert alert-danger">Error loading NFTs: ' + error.message + '</div></div>';
    }
  }
}
window.loadMyNFTs= loadMyNFTs;
// Add global handler for List for Sale button (must be outside DOMContentLoaded)
window.handleListForSale = async function(tokenId) {
  if (!window.ethereum) {
    alert('MetaMask not found!');
    return;
  }
  const priceEth = prompt('Enter listing price in ETH:');
  if (!priceEth || isNaN(priceEth) || Number(priceEth) <= 0) {
    alert('Invalid price.');
    return;
  }
  try {
    const provider = new ethers.providers.Web3Provider(window.ethereum);
    const signer = provider.getSigner();
    const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
    const contractABI = [
      {
        "inputs": [
          { "internalType": "uint256", "name": "tokenId", "type": "uint256" },
          { "internalType": "uint256", "name": "price", "type": "uint256" }
        ],
        "name": "listForSale",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function"
      },
      {
        "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }],
        "name": "priceOf",
        "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }],
        "stateMutability": "view",
        "type": "function"
      },
      {
        "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }],
        "name": "isForSale",
        "outputs": [{ "internalType": "bool", "name": "", "type": "bool" }],
        "stateMutability": "view",
        "type": "function"
      }
    ];
    const contract = new ethers.Contract(contractAddress, contractABI, signer);
    const priceWei = ethers.utils.parseEther(priceEth.toString());
    console.log("[LIST] Preparing to list token", tokenId);
    console.log("[LIST] Parsed price in wei:", priceWei.toString());
    const tx = await contract.listForSale(tokenId, priceWei);
    console.log("[TX] Transaction sent:", tx.hash);
    alert('Listing transaction sent! Waiting for confirmation...');
    const receipt = await tx.wait();
    console.log("✅ Listing confirmed for token", tokenId, "Receipt:", receipt);
    alert('NFT listed for sale!');
    await window.loadMyNFTs();
    if (typeof window.renderHomeAndExplore === 'function') window.renderHomeAndExplore();
  } catch (err) {
    // Enhanced error logging for debugging
    console.error('[LIST] Error listing NFT:', err);
    if (err && err.data && err.data.message) {
      alert('Error listing NFT: ' + err.data.message);
    } else if (err && err.error && err.error.message) {
      alert('Error listing NFT: ' + err.error.message);
    } else if (err && err.reason) {
      alert('Error listing NFT: ' + err.reason);
    } else if (err && err.message) {
      alert('Error listing NFT: ' + err.message);
    } else {
      alert('Error listing NFT: ' + JSON.stringify(err));
    }
    // Log all error object properties for deep debugging
    try {
      for (const key in err) {
        if (Object.prototype.hasOwnProperty.call(err, key)) {
          console.error(`[LIST][ERRPROP] ${key}:`, err[key]);
        }
      }
    } catch (e) {
      console.error('[LIST] Error logging error properties:', e);
    }
  }
};

// Add global handler for wallet NFT click to open modal
window.handleWalletNFTClick = async function(tokenId) {
  if (!window.myNFTs || !window.myNFTs.length) {
    alert('NFTs not loaded yet. Please try again.');
    return;
  }
  const nft = (window.myNFTs || []).find(n => String(n.tokenId) === String(tokenId));
  // --- Find the project for this NFT ---
  let project = null;
  if (nft && nft.tokenURI) {
    // Optionally, fetch project info by tokenId if available
    // For now, pass null or fetch as needed
  }
  if (nft) await showNFTDetailModal(nft, project);
  else alert('NFT not found for modal!');
};


// Show NFT detail modal
async function showNFTDetailModal(nft, project) {
  // --- Efficiently find project name and projectId for this NFT ---
  let projectName = 'Unknown';
  let projectIdForFloor = null;
  if (window.onChainProjects && nft.tokenURI) {
    let cid = nft.tokenURI.replace('ipfs://', '').split('/')[0];
    for (const proj of window.onChainProjects) {
      if (Array.isArray(proj.nftMetaCIDs) && proj.nftMetaCIDs.includes(cid)) {
        projectName = proj.name || proj.title || 'Unknown';
        projectIdForFloor = proj.projectId;
        break;
      }
      if (Array.isArray(proj.metadataURIs) && proj.metadataURIs.some(uri => uri.includes(cid))) {
        projectName = proj.name || proj.title || 'Unknown';
        projectIdForFloor = proj.projectId;
        break;
      }
    }
  }

  // --- Fetch floor price efficiently if projectId found ---
  let floorPrice = null;
  if (projectIdForFloor) {
    floorPrice = await getProjectFloorPrice(projectIdForFloor);
  }

  // Owner info
  const owner = nft.owner || 'Unknown';
  const connectedAddress = window.ethereum && window.ethereum.selectedAddress ? window.ethereum.selectedAddress.toLowerCase() : '';
  const isYou = owner && connectedAddress && owner.toLowerCase() === connectedAddress;
  // --- Fetch listing status ON-CHAIN for modal ---
  let isForSale = nft.isForSale;
  let price = nft.price;
  if (typeof isForSale === 'undefined') {
    try {
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      const signer = provider.getSigner();
      const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
      const contractABI = [
        { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "isForSale", "outputs": [{ "internalType": "bool", "name": "", "type": "bool" }], "stateMutability": "view", "type": "function" },
        { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "priceOf", "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }], "stateMutability": "view", "type": "function" }
      ];
      const contract = new ethers.Contract(contractAddress, contractABI, signer);
      isForSale = await contract.isForSale(nft.tokenId);
      if (isForSale) price = await contract.priceOf(nft.tokenId);
    } catch {}
  }

  // --- STAT BAR for status and attributes (vertical, small font) ---
  let statusHtml = `<div class='mb-2' style='font-size:0.95em;'><span class='stat-label' style='font-size:0.95em;'>Listed</span><br><span class='stat-value' style='font-size:0.95em;'>`;
  if (isForSale) {
    statusHtml += `${price ? Number(ethers.utils.formatEther(price)) + ' ETH' : '? ETH'}`;
  } else {
    statusHtml += 'Not listed';
  }
  statusHtml += `</span></div>`;
  let attributesHtml = '';
  if (nft.metadata.attributes && nft.metadata.attributes.length) {
    attributesHtml = `<div class='mb-2' style='font-size:0.95em;'><span class='stat-label' style='font-size:0.95em;'>Attributes:</span><br>` +
      nft.metadata.attributes.map(attr => `
        <span class='stat-label' style='font-size:0.95em;'>${attr.trait_type || ''}:</span> <span class='stat-value' style='font-size:0.95em;'>${attr.value || ''}</span><br>
      `).join('') + `</div>`;
  }
  // --- List/Cancel Listing Button ---
  let listingBtnHtml = '';
  if (isYou) {
    if (isForSale) {
      listingBtnHtml = `<button id="cancelListingBtn" class="btn btn-sm btn-danger mt-2">Cancel Listing</button>`;
    } else {
      listingBtnHtml = `<button id="listForSaleBtn" class="btn btn-sm btn-success mt-2">List for Sale</button>`;
    }
  }

  // Modal HTML
  const modalHtml = `
    <div class="modal fade" id="nftDetailModal" tabindex="-1" aria-labelledby="nftDetailModalLabel" aria-hidden="true">
      <div class="modal-dialog modal-lg modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title" id="nftDetailModalLabel">NFT Details</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <div class="modal-body">
            <div class="row">
              <div class="col-md-5 d-flex flex-column align-items-center">
                <img src="${ipfsToHttp(nft.metadata.image)}" class="img-fluid mb-3" style="max-height:300px;object-fit:cover;">
                <div class="mb-2"><strong>Floor Price:</strong> ${floorPrice !== null && typeof floorPrice !== 'undefined' ? floorPrice + ' ETH' : 'N/A'}</div>
                <div class="mb-2"><strong>Owned by:</strong> ${isYou ? 'You' : owner}</div>
              </div>
              <div class="col-md-7">
                <div class="mb-2"><strong>Project:</strong> ${projectName}</div>
                <div class="mb-2"><strong>NFT Name:</strong> ${nft.metadata.name || ''}</div>
                <div class="mb-2"><strong>Description:</strong> ${nft.metadata.description || ''}</div>
                ${statusHtml}
                ${attributesHtml}
                <div class="d-flex gap-2 mt-2">
                  ${listingBtnHtml}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
  // Remove any existing modal
  const existing = document.getElementById('nftDetailModal');
  if (existing) existing.remove();
  document.body.insertAdjacentHTML('beforeend', modalHtml);
  const modal = new bootstrap.Modal(document.getElementById('nftDetailModal'));
  modal.show();

  // --- List/Cancel Listing Button Logic ---
  if (isYou) {
    if (isForSale) {
      document.getElementById('cancelListingBtn').onclick = async function() {
        try {
          const provider = new ethers.providers.Web3Provider(window.ethereum);
          const signer = provider.getSigner();
          const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
          const contractABI = [
            { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "cancelListing", "outputs": [], "stateMutability": "nonpayable", "type": "function" }
          ];
          const contract = new ethers.Contract(contractAddress, contractABI, signer);
          showMintProgress('Cancelling listing...');
          const tx = await contract.cancelListing(nft.tokenId);
          await tx.wait();
          showMintProgress('Listing cancelled!');
          modal.hide();
          await window.loadMyNFTs();
        } catch (err) {
          showMintProgress('Error cancelling listing: ' + (err && err.message ? err.message : JSON.stringify(err)), true);
        }
      };
    } else {
      document.getElementById('listForSaleBtn').onclick = async function() {
        const priceEth = prompt('Enter listing price in ETH:');
        if (!priceEth || isNaN(priceEth) || Number(priceEth) <= 0) {
          alert('Invalid price.');
          return;
        }
        try {
          const provider = new ethers.providers.Web3Provider(window.ethereum);
          const signer = provider.getSigner();
          const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
          const contractABI = [
            { "inputs": [
              { "internalType": "uint256", "name": "tokenId", "type": "uint256" },
              { "internalType": "uint256", "name": "price", "type": "uint256" }
            ], "name": "listForSale", "outputs": [], "stateMutability": "nonpayable", "type": "function" }
          ];
          const contract = new ethers.Contract(contractAddress, contractABI, signer);
          const priceWei = ethers.utils.parseEther(priceEth.toString());
          showMintProgress('Listing NFT for sale...');
          const tx = await contract.listForSale(nft.tokenId, priceWei);
          await tx.wait();
          showMintProgress('NFT listed for sale!');
          modal.hide();
          await window.loadMyNFTs();
        } catch (err) {
          showMintProgress('Error listing NFT: ' + (err && err.message ? err.message : JSON.stringify(err)), true);
        }
      };
    }
  }
}

document.addEventListener('DOMContentLoaded', function() {
  console.log('DOMContentLoaded fired')
  // State
  let projects = [];
  window.projects = projects; // Make projects globally accessible
  let projectNFTImages = [];
  let projectNFTMetaCIDs = [];
  let uploadedImageCIDs = [];

  // --- AUTO-FIX: Ensure all projects with a valid creator have a projectId ---
  function fixProjectIds() {
    let projects = JSON.parse(localStorage.getItem('projects') || '[]');
    // Find the highest existing projectId
    let maxProjectId = 0;
    projects.forEach(p => {
      if (p.projectId && !isNaN(Number(p.projectId))) {
        maxProjectId = Math.max(maxProjectId, Number(p.projectId));
      }
    });
    let nextProjectId = maxProjectId + 1;
    let changed = false;
    projects.forEach((p, idx) => {
      // Only assign projectId if creator is valid
      if ((p.creator && p.creator !== 'null' && p.creator !== 'Unknown' && p.creator !== 'undefined') && (!p.projectId || isNaN(Number(p.projectId)))) {
        p.projectId = nextProjectId;
        nextProjectId++;
        changed = true;
        console.log('[AUTO-FIX] Assigned projectId', p.projectId, 'to project', p.name || p.id);
      } else if (!p.creator || p.creator === 'null' || p.creator === 'Unknown' || p.creator === 'undefined') {
        p.projectId = null;
        console.log('[AUTO-FIX] Skipped assigning projectId to project with invalid creator:', p.name || p.id);
      }
    });
    if (changed) {
      localStorage.setItem('projects', JSON.stringify(projects));
      console.log('[AUTO-FIX] Project IDs updated in localStorage.');
    }
  }
  fixProjectIds();
  // --- END AUTO-FIX ---

  // LocalStorage Persistence
  function saveProjects() {
    localStorage.setItem('projects', JSON.stringify(projects));
    window.projects = projects; // Update global reference
  }
  function loadProjects() {
    const data = localStorage.getItem('projects');
    if (data) {
      try {
        projects = JSON.parse(data);
        window.projects = projects; // Update global reference
      } catch (e) {
        projects = [];
        window.projects = projects; // Update global reference
      }
    }
    debugPrintProjectNames();
  }
  loadProjects();
  renderProjects(); // Ensure debug logs and UI update on page load

  // Modal Elements
  const createProjectModalElem = document.getElementById('createProjectModal');
  const projectDetailModalElem = document.getElementById('projectDetailModal');
  let createProjectModal = null;
  let projectDetailModal = null;
  if (createProjectModalElem) createProjectModal = new bootstrap.Modal(createProjectModalElem);
  if (projectDetailModalElem) projectDetailModal = new bootstrap.Modal(projectDetailModalElem);

  // Create Project
  const createProjectBtn = document.getElementById('createProjectBtn');
  const createProjectForm = document.getElementById('createProjectForm');
  if (createProjectBtn && createProjectModal) {
    createProjectBtn.onclick = () => {
      console.log('[DEBUG] Showing Launch New Project modal');
      createProjectModal.show();
    };
  }
  if (createProjectForm) {
    createProjectForm.onsubmit = async (e) => {
      console.log('[DEBUG] Submitting Launch New Project form');
      e.preventDefault();
      const name = document.getElementById('projectName')?.value || '';
      const desc = document.getElementById('projectDesc')?.value || '';
      const bannerFileInput = document.getElementById('projectBannerFile') || document.getElementById('projectBanner');
      const bannerFile = bannerFileInput && bannerFileInput.files[0];
      const launchDate = document.getElementById('launchDate')?.value || new Date().toISOString().slice(0, 16);
      const mintPrice = document.getElementById('mintPrice')?.value || '0.01';
      const maxMint = document.getElementById('maxMint')?.value || '100';
      const endDateInput = document.getElementById('endDate');
      const endDate = endDateInput && endDateInput.value ? endDateInput.value : '';
      if (!name || !desc || !bannerFile) return alert('Please fill in all fields and select a banner image');
      try {
        showMintProgress('Uploading banner image...');
        const bannerCID = await uploadToLighthouse(bannerFile);
        const bannerURL = `https://gateway.lighthouse.storage/ipfs/${bannerCID}`;
        
        // Create project on-chain first (marketplace style)
        try {
          const projectId = await createProjectOnChain(name, bannerURL, desc, mintPrice, maxMint, endDate);
          console.log('📊 Created project with ID:', projectId);
          await syncOnChainProjects(); // <--- ADDED
          
          // Then save to localStorage with creator address
          const connectedAddress = getConnectedWalletAddress();
        const project = {
          id: Date.now(),
            name, 
            desc, 
            bannerURL, 
            launchDate, 
            mintPrice, 
            maxMint, 
            status: 'Active', 
            nfts: [],
            creator: connectedAddress, // Store the creator's wallet address
            projectId: projectId, // Store the on-chain project ID
            endDate: endDate,
        };
        projects.push(project);
          saveProjects();
        renderProjects();
          renderMyProjects(); // Also update My Projects section
          if (createProjectModal) createProjectModal.hide();
          showMintProgress('Project created successfully! Now add metadata to make NFTs available for minting.');
          console.log('[DEBUG] Project created and modal hidden');
          
        } catch (onChainError) {
          showMintProgress('On-chain project creation failed: ' + onChainError.message, true);
          return;
        }
      } catch (err) {
        showMintProgress('Banner upload failed: ' + err.message, true);
      }
    };
  }

  // Render Upcoming Projects (All projects for everyone)
  function renderProjects() {
    const container = document.getElementById('upcomingProjects');
    if (!container) return;
    const connectedAddress = getConnectedWalletAddress();
    // Debug: log all projects and connected wallet
    console.log('🔍 [DEBUG] All projects:', projects);
    console.log('🔍 [DEBUG] Connected wallet:', connectedAddress);
    // Only show projects with a valid creator
    const filteredProjects = projects.filter(p => p.creator && p.creator !== 'null' && p.creator !== 'undefined' && p.creator !== 'Unknown');
    console.log('🔍 [DEBUG] Filtered projects:', filteredProjects);
    if (filteredProjects.length === 0) {
      container.innerHTML = '<div class="alert alert-info">No upcoming projects yet. Create one above!</div>';
      return;
    }
    // Track which project is in developer edit mode
    if (typeof window.devEditProjectId === 'undefined') window.devEditProjectId = null;
    container.innerHTML = `
      <h4 class="mb-3">Upcoming Projects</h4>
      ${filteredProjects.map(p => {
        const isCreator = connectedAddress && p.creator && p.creator.toLowerCase() === connectedAddress.toLowerCase();
        const isDevView = isCreator && window.devEditProjectId === p.id;
        const devSwitch = isCreator ? `
          <div class="form-check form-switch float-end">
            <input class="form-check-input" type="checkbox" id="devSwitch${p.id}" ${isDevView ? 'checked' : ''} onchange="toggleDevView(${p.id})">
            <label class="form-check-label" for="devSwitch${p.id}">Developer View</label>
          </div>
        ` : '';
        if (isDevView) {
          return `
          <div class="card mb-3 border-primary">
            <div class="card-header bg-light">
              ${devSwitch}
              <strong>Edit Project</strong>
            </div>
            <div class="card-body">
              <form onsubmit="saveProjectEdits(event, ${p.id})">
                <div class="mb-2">
                  <label class="form-label">Project Name</label>
                  <input class="form-control" id="editName${p.id}" value="${p.name}" required>
                </div>
                <div class="mb-2">
                  <label class="form-label">Description</label>
                  <textarea class="form-control" id="editDesc${p.id}" required>${p.desc}</textarea>
                </div>
                <div class="mb-2">
                  <label class="form-label">Launch Date</label>
                  <input type="datetime-local" class="form-control" id="editLaunch${p.id}" value="${p.launchDate}">
                </div>
                <div class="mb-2">
                  <label class="form-label">Mint Price (ETH)</label>
                  <input type="number" class="form-control" id="editMintPrice${p.id}" value="${p.mintPrice}" step="0.0001" required>
                </div>
                <div class="mb-2">
                  <label class="form-label">Max Mint</label>
                  <input type="number" class="form-control" id="editMaxMint${p.id}" value="${p.maxMint}" required>
                </div>
                <div class="mb-2">
                  <label class="form-label">Banner Image</label>
                  <input type="file" class="form-control" id="editBanner${p.id}" accept="image/*">
                  <img src="${p.bannerURL}" class="img-fluid mt-2" style="max-height:100px;">
                </div>
                <div class="mb-2">
                  <label class="form-label">End Date</label>
                  <input type="datetime-local" class="form-control" id="editEndDate${p.id}" value="${p.endDate}">
                </div>
                <button type="submit" class="btn btn-primary">Save Changes</button>
              </form>
            </div>
          </div>
          `;
        }
        // Mint button logic: only show to non-creators and if project is launched
        const showMintBtn = !isCreator && p.status === 'Launched';
        // NFT preview section (new format)
        let nftPreviewHtml = '<div class="col-12 text-muted">No NFT metadata uploaded yet.</div>';
        if (p.nftMetaCIDs && p.nftMetaCIDs.length > 0) {
          nftPreviewHtml = p.nftMetaCIDs.map((cid, i) =>
            `<div class='col-4'><img src='' data-cid='${cid}' class='img-fluid rounded nft-thumb' style='max-height:60px;object-fit:cover;cursor:pointer;' onclick='event.stopPropagation(); showNFTDetail("${cid}")'></div>`
          ).join('');
        }
        return `
          <div class="card mb-3">
        <div class="row g-0">
          <div class="col-md-4"><img src="${p.bannerURL}" class="img-fluid rounded-start"></div>
          <div class="col-md-8">
            <div class="card-body">
                  ${devSwitch}
              <h5 class="card-title">${p.name}</h5>
              <p class="card-text">${p.desc}</p>
                  <p class="card-text mb-1"><small class="text-muted">Launch: ${p.launchDate}</small></p>
                  <p class="card-text mb-1"><small class="text-muted">Mint Price: ${p.mintPrice} ETH</small></p>
                  <p class="card-text mb-1"><small class="text-muted">Max Mint: ${p.maxMint}</small></p>
                  <p class="card-text mb-1"><small class="text-muted">Creator: <a href="https://etherscan.io/address/${p.creator}" target="_blank">${p.creator.slice(0,6)}...${p.creator.slice(-4)}</a></small></p>
                  <div class="mt-2">
                    <strong>NFTs to be released:</strong>
                    <div class="row g-1 mt-1">${nftPreviewHtml}</div>
            </div>
                  ${showMintBtn ? '<button class="btn btn-success mt-2">Mint NFT</button>' : ''}
          </div>
        </div>
      </div>
          </div>
        `;
      }).join('')}
    `;
    // After rendering, lazy load NFT images
    setTimeout(() => {
      filteredProjects.forEach(p => {
        if (p.nftMetaCIDs && p.nftMetaCIDs.length > 0) {
          p.nftMetaCIDs.forEach(async (cid, i) => {
            const img = container.querySelector(`img[data-cid='${cid}']`);
            if (img) {
              try {
                const url = `https://gateway.lighthouse.storage/ipfs/${cid}`;
                const resp = await fetch(url);
                const meta = await resp.json();
                img.src = meta.image ? meta.image.replace('ipfs://', 'https://gateway.lighthouse.storage/ipfs/') : '';
              } catch {}
            }
          });
        }
      });
    }, 0);
  }

  // Developer View toggle handler
  window.toggleDevView = function(projectId) {
    if (window.devEditProjectId === projectId) {
      window.devEditProjectId = null;
    } else {
      window.devEditProjectId = projectId;
    }
    renderProjects();
  }

  // Save edits handler for Developer View card
  window.saveProjectEdits = async function(e, projectId) {
    e.preventDefault();
    const idx = projects.findIndex(p => p.id === projectId);
    if (idx === -1) return;
    const p = projects[idx];
    p.name = document.getElementById(`editName${projectId}`).value;
    p.desc = document.getElementById(`editDesc${projectId}`).value;
    p.launchDate = document.getElementById(`editLaunch${projectId}`).value;
    p.mintPrice = document.getElementById(`editMintPrice${projectId}`).value;
    p.maxMint = document.getElementById(`editMaxMint${projectId}`).value;
    // Banner image upload
    const bannerInput = document.getElementById(`editBanner${projectId}`);
    // Correctly get end date for this card
    const editEndDateInput = document.getElementById(`editEndDate${projectId}`);
    const editEndDate = editEndDateInput && editEndDateInput.value ? editEndDateInput.value : '';
    console.log(`[DEBUG] [DevCard] Saving project edits for ID ${projectId}. End Date:`, editEndDate);
    p.endDate = editEndDate;
    if (bannerInput && bannerInput.files && bannerInput.files[0]) {
      showMintProgress('Uploading new banner image...');
      const bannerCID = await uploadToLighthouse(bannerInput.files[0]);
      p.bannerURL = `https://gateway.lighthouse.storage/ipfs/${bannerCID}`;
    }
    saveProjects();
    window.devEditProjectId = null;
    renderProjects();
    renderMyProjects();
    showMintProgress('Project updated!');
  }

    // Delete project (both on-chain and locally)
  async function deleteProject(localProjectId, onChainProjectId) {
    try {
      console.log('🗑️ Deleting project:', { localProjectId, onChainProjectId });
      // Check if project is on-chain in the current contract
      const onChain = (window.onChainProjects || []).find(p => p.projectId == onChainProjectId);
      if (!onChain) {
        console.log('[DELETE] Project not on-chain (current contract), skipping on-chain deletion.');
      } else {
        // Proceed with on-chain deletion
        if (!window.ethereum) throw new Error('MetaMask not found');
        const provider = new ethers.providers.Web3Provider(window.ethereum);
        const signer = provider.getSigner();
        const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
        const contractABI = [
          { "inputs": [{ "internalType": "uint256", "name": "projectId", "type": "uint256" }], "name": "deleteProject", "outputs": [], "stateMutability": "nonpayable", "type": "function" }
        ];
        const contract = new ethers.Contract(contractAddress, contractABI, signer);
        contract.deleteProject(onChainProjectId).then(async (tx) => {
          console.log('📝 Delete transaction sent:', tx.hash);
          await tx.wait();
          console.log('✅ Project deleted on-chain');
        }).catch(error => {
          console.error('❌ Error deleting project on-chain:', error);
          alert('Error deleting project on-chain: ' + error.message);
        });
      }
      // Always delete locally
      let projects = window.projects || [];
      const projectIndex = projects.findIndex(p => p.id == localProjectId);
      if (projectIndex !== -1) {
        projects.splice(projectIndex, 1);
        localStorage.setItem('projects', JSON.stringify(projects));
        window.projects = projects;
        console.log('✅ Project deleted locally');
      } else {
        console.log('[DELETE] Project not found in localStorage, nothing to delete locally.');
      }
      // Refresh displays
      renderProjects();
      renderMyProjects();
      alert('Project deleted successfully!');
    } catch (error) {
      console.error('❌ Error deleting project:', error);
      alert('Error deleting project: ' + error.message);
    }
  }

  window.deleteProject = deleteProject;

  // NFT Metadata List in Project Details Modal
  async function renderProjectNFTs() {
    const container = document.getElementById('nftMetadataList');
    if (!container) return;
    if (!projectNFTMetaCIDs || projectNFTMetaCIDs.length === 0) {
      container.innerHTML = '<div class="alert alert-info">No NFT metadata uploaded yet.</div>';
      return;
    }
    container.innerHTML = '<div class="text-muted mb-2">NFT Metadata:</div>';
    for (let i = 0; i < projectNFTMetaCIDs.length; i++) {
      const cid = projectNFTMetaCIDs[i];
      const url = `https://gateway.lighthouse.storage/ipfs/${cid}`;
      let meta = null;
      let metaHtml = '';
      try {
        const resp = await fetch(url);
        meta = await resp.json();
        metaHtml = `
          <div class="card mb-2">
            <div class="row g-0">
              <div class="col-md-2 d-flex align-items-center justify-content-center">
                <img src="${meta.image?.replace('ipfs://', 'https://gateway.lighthouse.storage/ipfs/')}" class="img-fluid rounded" style="max-height:80px;max-width:80px;object-fit:cover;" onerror="this.style.display='none'">
              </div>
              <div class="col-md-10">
                <div class="card-body py-2">
                  <h6 class="card-title mb-1">${meta.name || 'NFT #' + (i+1)}</h6>
                  <div class="small text-muted mb-1">${meta.description || ''}</div>
                  <a href="${url}" target="_blank" class="small">View Metadata</a>
                  ${meta.attributes ? `<div class="mt-1 small">${meta.attributes.map(attr => `<span class='badge bg-secondary me-1'>${attr.trait_type || ''}: ${attr.value || ''}</span>`).join('')}</div>` : ''}
            </div>
          </div>
        </div>
      </div>
        `;
      } catch (e) {
        metaHtml = `<div class="alert alert-warning">Could not load metadata for CID: ${cid}</div>`;
      }
      container.innerHTML += metaHtml;
    }
  }

  // Show uploaded image CIDs and mapping info
  const uploadedImageCIDsDiv = document.getElementById('uploadedImageCIDs');
  function updateUploadedImageCIDs() {
    if (!uploadedImageCIDsDiv) return;
    if (!uploadedImageCIDs.length) {
      uploadedImageCIDsDiv.innerHTML = '';
      return;
    }
    uploadedImageCIDsDiv.innerHTML = '<strong>Uploaded Image CIDs:</strong><ol>' + uploadedImageCIDs.map((cid, i) => `<li><code>${cid}</code></li>`).join('') + '</ol>';
    if (manualMetadataUpload) manualMetadataUpload.style.display = '';
  }

  // Drag & Drop NFT Images (upload to Lighthouse immediately)
  const dropzone = document.getElementById('dropzone');
  const nftImagesInput = document.getElementById('nftImagesInput');
  const selectedImagesList = document.getElementById('selectedImagesList');
  const manualMetadataUpload = document.getElementById('manualMetadataUpload');
  const manualMetadataInput = document.getElementById('manualMetadataInput');
  const metadataActionBtn = document.getElementById('metadataActionBtn');

  function updateSelectedImagesList() {
    if (!selectedImagesList) return;
    if (!projectNFTImages || projectNFTImages.length === 0) {
      selectedImagesList.innerHTML = '<span class="text-muted">No images selected.</span>';
      return;
    }
    selectedImagesList.innerHTML = '<strong>Selected Images:</strong> ' + projectNFTImages.map(f => f.name).join(', ');
  }

  if (dropzone && nftImagesInput) {
    dropzone.onclick = () => nftImagesInput.click();
    dropzone.ondragover = e => { e.preventDefault(); dropzone.classList.add('bg-light'); };
    dropzone.ondragleave = e => { e.preventDefault(); dropzone.classList.remove('bg-light'); };
    dropzone.ondrop = async e => {
      e.preventDefault();
      dropzone.classList.remove('bg-light');
      projectNFTImages = Array.from(e.dataTransfer.files);
      showMintProgress(`${projectNFTImages.length} images selected. Uploading...`);
      updateSelectedImagesList();
      uploadedImageCIDs = [];
      for (let i = 0; i < projectNFTImages.length; i++) {
        const cid = await uploadToLighthouse(projectNFTImages[i]);
        uploadedImageCIDs.push(cid);
        showMintProgress(`Uploaded ${i+1}/${projectNFTImages.length} images.`);
      }
      showMintProgress('All images uploaded. Now upload your metadata JSON files.');
      updateUploadedImageCIDs();
    };
    nftImagesInput.onchange = async e => {
      projectNFTImages = Array.from(e.target.files);
      showMintProgress(`${projectNFTImages.length} images selected. Uploading...`);
      updateSelectedImagesList();
      uploadedImageCIDs = [];
      for (let i = 0; i < projectNFTImages.length; i++) {
        const cid = await uploadToLighthouse(projectNFTImages[i]);
        uploadedImageCIDs.push(cid);
        showMintProgress(`Uploaded ${i+1}/${projectNFTImages.length} images.`);
      }
      showMintProgress('All images uploaded. Now upload your metadata JSON files.');
      updateUploadedImageCIDs();
    };
  }

  // Metadata upload logic: inject image CID by order
  if (metadataActionBtn && manualMetadataInput) {
    metadataActionBtn.onclick = async function() {
      const files = Array.from(manualMetadataInput.files || []);
      console.log('[DEBUG] Selected metadata files:', files);
      let metadataObjects = [];

      if (files.length === 1) {
        // Try to parse as array
        let content = await files[0].text();
        try {
          let parsed = JSON.parse(content);
          if (Array.isArray(parsed)) {
            metadataObjects = parsed;
          } else {
            metadataObjects = [parsed];
          }
        } catch (e) {
          showMintProgress('Invalid JSON in file.', true);
          console.error('[DEBUG] Invalid JSON in file:', e);
          return;
        }
      } else {
        // Multiple files, each should be a single object
        for (let file of files) {
          try {
            let obj = JSON.parse(await file.text());
            metadataObjects.push(obj);
          } catch (e) {
            showMintProgress(`Invalid JSON in file ${file.name}`, true);
            console.error(`[DEBUG] Invalid JSON in file ${file.name}:`, e);
            return;
          }
        }
      }

      console.log('[DEBUG] Parsed metadata objects:', metadataObjects);
      if (metadataObjects.length !== uploadedImageCIDs.length) {
        showMintProgress(`Number of metadata objects (${metadataObjects.length}) must match number of images (${uploadedImageCIDs.length}).`, true);
        console.error('[DEBUG] Metadata/images count mismatch:', metadataObjects.length, uploadedImageCIDs.length);
        return;
      }

      showMintProgress('Uploading metadata files...');
      projectNFTMetaCIDs = [];
      for (let i = 0; i < metadataObjects.length; i++) {
        metadataObjects[i].image = `ipfs://${uploadedImageCIDs[i]}`;
        const metaFile = new File([JSON.stringify(metadataObjects[i], null, 2)], `metadata-${i+1}.json`, { type: 'application/json' });
        const metaCID = await uploadToLighthouse(metaFile);
        projectNFTMetaCIDs.push(metaCID);
        showMintProgress(`Uploaded metadata ${i+1}/${metadataObjects.length}`);
      }
      console.log('[DEBUG] Uploaded metadata CIDs:', projectNFTMetaCIDs);
      showMintProgress('All metadata uploaded. Ready to launch!');
      // Always update the correct project by matching on projectId or id
      let updated = false;
      if (selectedProject) {
        const idx = projects.findIndex(p => p.id === selectedProject.id);
        if (idx !== -1) {
          projects[idx].nftMetaCIDs = [...projectNFTMetaCIDs];
          projects[idx].status = 'Launched';
          updated = true;
          console.log('[DEBUG] Project status set to Launched (by selectedProject):', projects[idx]);
        }
      }
      if (!updated && projectNFTMetaCIDs.length > 0) {
        // Fallback: try to find the most recently updated project with matching CIDs
        for (let i = projects.length - 1; i >= 0; i--) {
          if (Array.isArray(projects[i].nftMetaCIDs) && projects[i].nftMetaCIDs.length === projectNFTMetaCIDs.length) {
            projects[i].nftMetaCIDs = [...projectNFTMetaCIDs];
            projects[i].status = 'Launched';
            updated = true;
            console.log('[DEBUG] Project status set to Launched (by fallback):', projects[i]);
            break;
          }
        }
      }
      if (!updated) {
        console.warn('[DEBUG] Could not set project status to Launched: no matching project found.');
      }
      saveProjects();
      await renderProjectNFTs();
      // Remove Confirm Launch button logic (auto-launch now)
      // After uploading metadata to IPFS and updating local project:
      if (selectedProject && selectedProject.projectId && projectNFTMetaCIDs.length > 0) {
        if (confirm('Metadata uploaded to IPFS. Register metadata on-chain now?')) {
          try {
            await addMetadataToProjectOnChain(selectedProject.projectId, projectNFTMetaCIDs);
            await syncOnChainProjects();
          } catch (e) {
            showMintProgress('Failed to register metadata on-chain: ' + e.message, true);
          }
        } else {
          showMintProgress('You must register metadata on-chain before minting is possible.', true);
        }
      }
    };
  }

  // Mint NFTs
  const mintNFTsBtn = document.getElementById('mintNFTsBtn');
  if (mintNFTsBtn) {
    mintNFTsBtn.onclick = async () => {
      if (!projectNFTMetaCIDs.length) return showMintProgress('No metadata uploaded.', true);
      showMintProgress('Minting NFTs...');
      for (let i = 0; i < projectNFTMetaCIDs.length; i++) {
        const tokenURI = `ipfs://${projectNFTMetaCIDs[i]}`;
        await mintNFT(tokenURI);
        showMintProgress(`Minted NFT ${i+1}/${projectNFTMetaCIDs.length}`);
      }
      showMintProgress('All NFTs minted!');
    };
  }

  // Project Details Modal
  window.viewProject = async function(id) {
    selectedProject = projects.find(p => p.id === id);
    if (!selectedProject) return;
    // Show info section, hide others
    document.getElementById('projectInfoSection').style.display = '';
    document.getElementById('editProjectForm').style.display = 'none';
    document.getElementById('uploadNFTSection').style.display = 'none';
    // Populate info fields
    document.getElementById('detailBanner').src = selectedProject.bannerURL || '';
    document.getElementById('detailProjectTitle').textContent = selectedProject.name || '';
    document.getElementById('detailDesc').textContent = selectedProject.desc || '';
    document.getElementById('detailLaunchDate').textContent = selectedProject.launchDate || '';
    document.getElementById('detailMintPrice').textContent = selectedProject.mintPrice || '';
    document.getElementById('detailMaxMint').textContent = selectedProject.maxMint || '';
    document.getElementById('detailEndDate').textContent = selectedProject.endDate || '';
    // Render NFT previews (images + attributes)
    const nftList = document.getElementById('nftMetadataList');
    nftList.innerHTML = '';
    if (selectedProject.nftMetaCIDs && selectedProject.nftMetaCIDs.length > 0) {
      for (let i = 0; i < selectedProject.nftMetaCIDs.length; i++) {
        const cid = selectedProject.nftMetaCIDs[i];
        const url = `https://gateway.lighthouse.storage/ipfs/${cid}`;
        let meta = null;
        try {
          const resp = await fetch(url);
          meta = await resp.json();
          nftList.innerHTML += `
            <div class="col-md-4 mb-2">
              <div class="card h-100">
                <img src="${meta.image ? meta.image.replace('ipfs://', 'https://gateway.lighthouse.storage/ipfs/') : ''}" class="card-img-top nft-thumb" style="max-height:100px;object-fit:cover;cursor:pointer;" onclick="showNFTDetail('${cid}')">
                <div class="card-body p-2">
                  <h6 class="card-title mb-1">${meta.name || 'NFT #' + (i+1)}</h6>
                  <div class="small text-muted mb-1">${meta.description || ''}</div>
                  ${meta.attributes ? `<div class="mt-1 small">${meta.attributes.map(attr => `<span class='badge bg-secondary me-1'>${attr.trait_type || ''}: ${attr.value || ''}</span>`).join('')}</div>` : ''}
                  <a href="${url}" target="_blank" class="small">View Metadata</a>
                </div>
              </div>
            </div>
          `;
        } catch (e) {
          nftList.innerHTML += `<div class="col-12 alert alert-warning">Could not load metadata for CID: ${cid}</div>`;
        }
      }
    } else {
      nftList.innerHTML = '<div class="col-12 text-muted">No NFT metadata uploaded yet.</div>';
    }
    // Show modal
    const modal = new bootstrap.Modal(document.getElementById('projectDetailModal'));
    modal.show();
  };

  // Edit Project button handler
  document.getElementById('editProjectBtn').onclick = function() {
    showProjectDetailSection();
  };
  // Cancel Edit Project
  document.getElementById('cancelEditProjectBtn').onclick = function() {
    showProjectDetailSection();
  };
  // Upload NFT button handler
  document.getElementById('uploadNFTBtn').onclick = function() {
    showUploadNFTSection();
  };

  // Edit Project modal form submit handler
  const editProjectForm = document.getElementById('editProjectForm');
  if (editProjectForm) {
    editProjectForm.onsubmit = async function(e) {
      e.preventDefault();
      if (!selectedProject) return;
      const idx = projects.findIndex(p => p.id === selectedProject.id);
      if (idx === -1) return;
      const p = projects[idx];
      p.name = document.getElementById('editProjectName').value;
      p.desc = document.getElementById('editProjectDesc').value;
      p.launchDate = document.getElementById('editLaunchDate').value;
      p.mintPrice = document.getElementById('editMintPrice').value;
      p.maxMint = document.getElementById('editMaxMint').value;
      // Banner image upload
      const bannerInput = document.getElementById('editProjectBanner');
      // Correctly get end date for modal
      const editEndDateInput = document.getElementById('editEndDate');
      const editEndDate = editEndDateInput && editEndDateInput.value ? editEndDateInput.value : '';
      console.log(`[DEBUG] [Modal] Saving project edits for ID ${selectedProject.id}. End Date:`, editEndDate);
      p.endDate = editEndDate;
      if (bannerInput && bannerInput.files && bannerInput.files[0]) {
        showMintProgress('Uploading new banner image...');
        const bannerCID = await uploadToLighthouse(bannerInput.files[0]);
        p.bannerURL = `https://gateway.lighthouse.storage/ipfs/${bannerCID}`;
      }
      saveProjects();
      renderProjects();
      renderMyProjects();
      // Hide modal
      const modalElem = document.getElementById('projectDetailModal');
      const modal = bootstrap.Modal.getInstance(modalElem);
      if (modal) modal.hide();
      showMintProgress('Project updated!');
    };
    // Preview banner image on file select
    document.getElementById('editProjectBanner').onchange = function(e) {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = function(ev) {
          document.getElementById('editBannerPreview').src = ev.target.result;
        };
        reader.readAsDataURL(file);
      }
    };
  }

  // Wallet Connect
  const connectWalletBtn = document.getElementById('connectWalletBtn');
  if (connectWalletBtn) {
    connectWalletBtn.onclick = function() { connectWallet(); };
  }

  // Refresh NFTs Button
  const refreshNFTsBtn = document.getElementById('refreshNFTsBtn');
  if (refreshNFTsBtn) {
    refreshNFTsBtn.onclick = function() { loadMyNFTs(); };
  }

  // Navbar Navigation
  const navHome = document.getElementById('navHome');
  const navExplore = document.getElementById('navExplore');
  const navLaunch = document.getElementById('navLaunch');
  const navWallet = document.getElementById('navWallet');
  const pageHome = document.getElementById('pageHome');
  const pageLaunch = document.getElementById('pageLaunch');
  const pageWallet = document.getElementById('pageWallet');
  if (navHome) navHome.onclick = () => showPage(pageHome);
  if (navExplore) navExplore.onclick = () => showPage(pageHome);
  if (navLaunch) navLaunch.onclick = () => showPage(pageLaunch);
  if (navWallet) navWallet.onclick = () => showPage(pageWallet);

  // Navigation for Launches page
  const navLaunches = document.getElementById('navLaunches');
  const pageLaunches = document.getElementById('pageLaunches');
  if (navLaunches && pageLaunches) {
    navLaunches.onclick = () => showPage(pageLaunches);
  }

  // Show page helper (update to include Launches)
  function showPage(page) {
    [pageHome, pageLaunch, pageWallet, pageLaunches].forEach(p => { if (p) p.classList.add('d-none'); });
    if (page) page.classList.remove('d-none');
  }

  // Helper to format date and time separately
  function formatDateOnly(dateStr) {
    if (!dateStr) return '';
    return dateStr.split('T')[0];
  }
  function formatTimeOnly(dateStr) {
    if (!dateStr) return '';
    const t = dateStr.split('T')[1];
    return t ? t.slice(0,5) : '';
  }

  async function getNFTThumbnails(metaCIDs) {
    if (!metaCIDs || !metaCIDs.length) return [];
    const thumbs = await Promise.all(metaCIDs.map(async (cid) => {
      try {
        const url = `https://gateway.lighthouse.storage/ipfs/${cid}`;
        const resp = await fetch(url);
        const meta = await resp.json();
        return meta.image ? meta.image.replace('ipfs://', 'https://gateway.lighthouse.storage/ipfs/') : '';
      } catch {
        return '';
      }
    }));
    return thumbs;
  }

  async function renderLaunchesProjects() {
    const container = document.getElementById('launchesProjects');
    if (!container) return;
    const now = new Date();
    // Use endDate if available, otherwise treat endDate as launchDate (single-mint window)
    const filteredProjects = (window.onChainProjects || []).filter(p => p.creator && p.creator !== 'null' && p.creator !== 'undefined' && p.creator !== 'Unknown' && p.status === 'Launched');
    // Only allow a project to appear in one section: Live > Upcoming > Past
    const live = filteredProjects.filter(p => {
      const launch = new Date(p.launchDate);
      const end = p.endDate ? new Date(p.endDate) : launch;
      return launch <= now && now <= end;
    });
    const liveIds = new Set(live.map(p => p.projectId));
    const upcoming = filteredProjects.filter(p => {
      const launch = new Date(p.launchDate);
      const end = p.endDate ? new Date(p.endDate) : launch;
      return new Date(p.launchDate) > now && !liveIds.has(p.projectId);
    });
    const upcomingIds = new Set(upcoming.map(p => p.projectId));
    const past = filteredProjects.filter(p => {
      const launch = new Date(p.launchDate);
      const end = p.endDate ? new Date(p.endDate) : launch;
      return now > end && !liveIds.has(p.projectId) && !upcomingIds.has(p.projectId);
    });

    async function renderSection(title, projectsList, showMintBtn) {
      const sectionId = title.replace(/\s+/g, '').toLowerCase();
      let html = `<h4 class="mb-3">${title}</h4>`;
      if (!projectsList.length) {
        html += `<div class='alert alert-info'>No ${title.toLowerCase()} projects.</div>`;
        return html;
      }
      const cards = await Promise.all(projectsList.map(async p => {
        // Fetch metadata for all NFTs
        let thumbs = [];
        let metas = [];
        if (p.nftMetaCIDs && p.nftMetaCIDs.length > 0) {
          thumbs = await Promise.all(p.nftMetaCIDs.map(async (cid) => {
            try {
              const url = `https://gateway.lighthouse.storage/ipfs/${cid}`;
              const resp = await fetch(url);
              const meta = await resp.json();
              metas.push(meta);
              return meta.image ? meta.image.replace('ipfs://', 'https://gateway.lighthouse.storage/ipfs/') : '';
            } catch {
              metas.push(null);
              return '';
            }
          }));
        }
        return `
          <div class="card mb-3 launches-fixed-card" style="background: #181a20; color: #fff; border-radius: 12px; border: 1px solid #23272f; box-shadow: none; font-family: inherit; font-size: 1rem; height: 200px; min-height: 200px; max-height: 200px; display: flex; flex-direction: row; align-items: stretch; overflow: hidden; cursor: pointer;" onclick="window.viewLaunchProject(${p.projectId})">
            <div style="width: 200px; height: 100%; flex-shrink: 0;">
              <img src="${p.bannerURL}" class="card-img-left" style="width: 100%; height: 100%; object-fit: cover; border-top-left-radius: 12px; border-bottom-left-radius: 12px;">
            </div>
            <div class="card-body d-flex flex-column justify-content-center" style="padding: 1.2rem; flex: 1 1 0;">
              <h5 class="card-title" style="font-weight: normal; color: #fff; font-size: 1.25rem; margin-bottom: 0.5em; font-family: inherit;">${p.name}</h5>
              <p class="card-text" style="color: #fff; font-size: 1rem; margin-bottom: 0.5em; font-family: inherit; font-weight: normal;">${p.desc}</p>
              <span id="countdown-${p.projectId}" style="color: #fff; font-size: 0.98rem; font-family: inherit; font-weight: normal; margin-bottom: 0.4em; display: block;" data-debug=""></span>
              <div style="display: flex; flex-direction: column; gap: 0.2em;">
                <span style="color: #fff; font-family: inherit; font-size: 1rem; font-weight: normal;">Launch Date: ${formatDateOnly(p.launchDate)}</span>
                <span style="color: #fff; font-family: inherit; font-size: 1rem; font-weight: normal;">Time: ${formatTimeOnly(p.launchDate)}</span>
                <span style="color: #fff; font-family: inherit; font-size: 1rem; font-weight: normal;">Mint Price: ${p.mintPrice} ETH</span>
                <span style="color: #fff; font-family: inherit; font-size: 1rem; font-weight: normal;">Max Supply: ${p.maxMint}</span>
                <span style="color: #fff; font-family: inherit; font-size: 1rem; font-weight: normal;">Creator: <a href="https://etherscan.io/address/${p.creator}" target="_blank" style="color: #fff; text-decoration: underline; font-family: inherit; font-size: 1rem; font-weight: normal;">${p.creator.slice(0,6)}...${p.creator.slice(-4)}</a></span>
              </div>
            </div>
          </div>
        `;
      }));
      html += `<div class="row g-4">${cards.join('')}</div>`;
      return html;
    }

    Promise.all([
      renderSection('Upcoming Launch', upcoming, false),
      renderSection('Live Now', live, true),
      renderSection('Past Project', past, false)
    ]).then(([upcomingHtml, liveHtml, pastHtml]) => {
      container.innerHTML = `${upcomingHtml}${liveHtml}${pastHtml}`;
    });
  }

  // Render Home and Explore with launched projects
  function renderLaunchedProjectsGrid(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const launchedProjects = projects.filter(p => p.status === 'Launched' && p.creator && p.creator !== 'null' && p.creator !== 'undefined' && p.creator !== 'Unknown');
    if (launchedProjects.length === 0) {
      container.innerHTML = '<div class="alert alert-info">No launched projects yet.</div>';
      return;
    }
    container.innerHTML = `
      <div class="row g-4">
        ${launchedProjects.map(p => `
          <div class="col-md-6 col-lg-4">
            <div class="card h-100 shadow-sm launches-card" style="cursor:pointer;" onclick="viewLaunchProject(${p.id})">
              <img src="${p.bannerURL}" class="card-img-top" style="height: 200px; object-fit: cover;">
              <div class="card-body">
                <h5 class="card-title">${p.name}</h5>
                <p class="card-text">${p.desc}</p>
                <p class="card-text mb-1"><small class="text-muted">Launch: ${p.launchDate}</small></p>
                <p class="card-text mb-1"><small class="text-muted">Mint Price: ${p.mintPrice} ETH</small></p>
                <p class="card-text mb-1"><small class="text-muted">Max Mint: ${p.maxMint}</small></p>
                <p class="card-text mb-1"><small class="text-muted">Creator: <a href="https://etherscan.io/address/${p.creator}" target="_blank">${p.creator.slice(0,6)}...${p.creator.slice(-4)}</a></small></p>
                <div class="mt-2">
                  <strong>NFTs to be released:</strong>
                  <div class="row g-1 mt-1">
                    ${p.nftMetaCIDs && p.nftMetaCIDs.length > 0 ? p.nftMetaCIDs.map((cid, i) =>
                      `<div class='col-4'><img src='' data-cid='${cid}' class='img-fluid rounded nft-thumb' style='max-height:60px;object-fit:cover;cursor:pointer;' onclick='event.stopPropagation(); showNFTDetail("${cid}")'></div>`
                    ).join('') : '<div class="col-12 text-muted">No NFT metadata uploaded yet.</div>'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  // Call renderLaunchedProjectsGrid for Home and Explore
  function renderHomeAndExplore() {
    renderLaunchedProjectsGrid('collectionsGrid'); // Home
    renderLaunchedProjectsGrid('exploreGrid');     // Explore (if exists)
  }

  // On DOMContentLoaded, render Home/Explore and Launches
  renderHomeAndExplore();
  renderLaunchesProjects();

  // Also call after project changes
  const _origSaveProjects = saveProjects;
  window.saveProjects = function() {
    _origSaveProjects.apply(this, arguments);
    renderLaunchesProjects();
  };

  // View Launch Project Details (modal)
  window.viewLaunchProject = async function(projectId) {
    const project = (window.onChainProjects || []).find(p => p.projectId == projectId || p.id == projectId);
    if (!project) return;
    const modal = new bootstrap.Modal(document.getElementById('launchProjectDetailModal'));
    const content = document.getElementById('launchProjectDetailContent');
    const now = new Date();
    const launch = new Date(project.launchDate);
    const end = project.endDate ? new Date(project.endDate) : launch;
    const connectedAddress = getConnectedWalletAddress && getConnectedWalletAddress();
    const isCreator = connectedAddress && project.creator && project.creator.toLowerCase() === connectedAddress.toLowerCase();
    let mintBtnHtml = '';
    // Debug: print all relevant conditions for Mint button
    console.log('[MINT DEBUG] isCreator:', isCreator, 'status:', project.status, 'onChain:', project.onChain, 'nftMetaCIDs:', project.nftMetaCIDs, 'launchDate:', project.launchDate, 'endDate:', project.endDate);
    if (typeof project.onChain === 'undefined') {
      console.log('[MINT DEBUG] Full project object (onChain undefined):', project);
    }
    const nowDebug = new Date();
    const launchDebug = new Date(project.launchDate);
    const endDebug = project.endDate ? new Date(project.endDate) : launchDebug;
    const isLiveDebug = launchDebug <= nowDebug && nowDebug <= endDebug;
    console.log('[MINT DEBUG] isLive:', isLiveDebug, 'now:', nowDebug, 'launch:', launchDebug, 'end:', endDebug);
    if (!isCreator && project.status === 'Launched') {
      // Check if project is live (between launchDate and endDate)
      const now = new Date();
      const launch = new Date(project.launchDate);
      const end = project.endDate ? new Date(project.endDate) : launch;
      const isLive = launch <= now && now <= end;
      if (isLive && project.nftMetaCIDs && project.nftMetaCIDs.length && project.onChain) {
        // Replace single mint button with a form for minting multiple NFTs
        mintBtnHtml = `
          <form id="mintNFTForm" class="mt-3">
            <div class="input-group mb-2" style="max-width:200px;">
              <input type="number" class="form-control" id="mintAmountInput" min="1" max="${project.maxMint}" value="1" required>
              <button type="submit" class="btn btn-success">Mint NFT(s)</button>
            </div>
            <div class="small text-muted">
              Max mint per account: ${project.maxMint} <br>
              Current supply: <span id="currentSupplySpan">...</span> / ${project.nftMetaCIDs.length}
            </div>
          </form>
          <div id="mintErrorMsg" class="text-danger small mt-1" style="display:none;"></div>
        `;
      } else {
        console.log('[MINT DEBUG] Mint button not shown because:', {
          isLive,
          hasMeta: !!(project.nftMetaCIDs && project.nftMetaCIDs.length),
          onChain: project.onChain
        });
      }
    } else {
      console.log('[MINT DEBUG] Mint button not shown because: isCreator or status not Launched', { isCreator, status: project.status });
    }

    // Build NFT previews HTML
    let nftPreviewsHtml = '';
    if (project.nftMetaCIDs && project.nftMetaCIDs.length > 0) {
      for (let i = 0; i < project.nftMetaCIDs.length; i++) {
        const cid = project.nftMetaCIDs[i];
        nftPreviewsHtml += `
          <div class="col-md-4 mb-2">
            <div class="card h-100">
              <img src="" data-cid="${cid}" class="card-img-top nft-thumb" style="max-height:100px;object-fit:cover;cursor:pointer;" onclick="showNFTDetail('${cid}')">
              <div class="card-body p-2">
                <h6 class="card-title mb-1">NFT #${i+1}</h6>
                <a href="https://gateway.lighthouse.storage/ipfs/${cid}" target="_blank" class="small">View Metadata</a>
              </div>
            </div>
          </div>
        `;
      }
    } else {
      nftPreviewsHtml = '<div class="col-12 text-muted">No NFT metadata uploaded yet.</div>';
    }

    // Compose modal HTML
    let html = `
      <div class="row">
        <div class="col-md-7 order-md-2">
          <h4>${project.name}</h4>
          <p>${project.desc}</p>
          <p><strong>Launch Date:</strong> ${project.launchDate ? project.launchDate.split('T')[0] : ''}</p>
          <p><strong>Time:</strong> ${project.launchDate ? (project.launchDate.split('T')[1] ? project.launchDate.split('T')[1].slice(0,5) : '') : ''}</p>
          <p><strong>End Date:</strong> ${project.endDate ? project.endDate.split('T')[0] : ''}</p>
          <p><strong>End Time:</strong> ${project.endDate ? (project.endDate.split('T')[1] ? project.endDate.split('T')[1].slice(0,5) : '') : ''}</p>
          <p><strong>Mint Price:</strong> ${project.mintPrice} ETH</p>
          <p><strong>Max Mint:</strong> ${project.maxMint}</p>
          <p><strong>Creator:</strong> <a href="https://etherscan.io/address/${project.creator}" target="_blank">${project.creator}</a></p>
          ${mintBtnHtml}
        </div>
        <div class="col-md-5 order-md-1">
          <img src="${project.bannerURL}" class="img-fluid rounded mb-3" style="max-height:200px;">
        </div>
      </div>
      <hr>
      <div><strong>NFTs to be released:</strong></div>
      <div id="launchNFTsPreview" class="row g-3 mt-2">${nftPreviewsHtml}</div>
      ${mintBtnHtml}
    `;
    content.innerHTML = html;
    
    // Proper focus management
    const modalElement = document.getElementById('launchProjectDetailModal');
    modalElement.addEventListener('shown.bs.modal', function() {
      const closeBtn = modalElement.querySelector('.btn-close');
      if (closeBtn) closeBtn.focus();
    });
    
    modalElement.addEventListener('hidden.bs.modal', function() {
      // Return focus to the element that opened the modal
      const triggerElement = document.querySelector(`[onclick*="viewLaunchProject(${projectId})"]`);
      if (triggerElement) triggerElement.focus();
    });
    
    modal.show();

    // --- NEW: Fetch and set NFT images in the modal ---
    if (project.nftMetaCIDs && project.nftMetaCIDs.length > 0) {
      for (let i = 0; i < project.nftMetaCIDs.length; i++) {
        const cid = project.nftMetaCIDs[i];
        const img = document.querySelector(`#launchNFTsPreview img[data-cid='${cid}']`);
        if (img) {
          try {
            const url = `https://gateway.lighthouse.storage/ipfs/${cid}`;
            fetch(url)
              .then(resp => resp.json())
              .then(meta => {
                if (meta.image) {
                  img.src = meta.image.replace('ipfs://', 'https://gateway.lighthouse.storage/ipfs/');
                } else {
                  img.src = 'https://via.placeholder.com/100x100?text=No+Image';
                }
              })
              .catch(() => {
                img.src = 'https://via.placeholder.com/100x100?text=No+Image';
              });
          } catch {
            img.src = 'https://via.placeholder.com/100x100?text=No+Image';
          }
        }
      }
    }

    // Attach mint button handler if present
    if (!isCreator && project.status === 'Launched') {
      // Check if project is live (between launchDate and endDate)
      const now = new Date();
      const launch = new Date(project.launchDate);
      const end = project.endDate ? new Date(project.endDate) : launch;
      const isLive = launch <= now && now <= end;
      if (isLive && project.nftMetaCIDs && project.nftMetaCIDs.length && project.onChain) {
        // Replace single mint button with a form for minting multiple NFTs
        mintBtnHtml = `
          <form id="mintNFTForm" class="mt-3">
            <div class="input-group mb-2" style="max-width:200px;">
              <input type="number" class="form-control" id="mintAmountInput" min="1" max="${project.maxMint}" value="1" required>
              <button type="submit" class="btn btn-success">Mint NFT(s)</button>
            </div>
            <div class="small text-muted">
              Max mint per account: ${project.maxMint} <br>
              Current supply: <span id="currentSupplySpan">...</span> / ${project.nftMetaCIDs.length}
            </div>
          </form>
          <div id="mintErrorMsg" class="text-danger small mt-1" style="display:none;"></div>
        `;
      } else {
        console.log('[MINT DEBUG] Mint button not shown because:', {
          isLive,
          hasMeta: !!(project.nftMetaCIDs && project.nftMetaCIDs.length),
          onChain: project.onChain
        });
      }
    } else {
      console.log('[MINT DEBUG] Mint button not shown because: isCreator or status not Launched', { isCreator, status: project.status });
    }
    // --- PATCH: Mint form logic for multi-mint and validation ---
    setTimeout(() => {
      const mintForm = document.getElementById('mintNFTForm');
      const mintAmountInput = document.getElementById('mintAmountInput');
      const mintErrorMsg = document.getElementById('mintErrorMsg');
      const currentSupplySpan = document.getElementById('currentSupplySpan');
      // Debug log before usage
      console.log('[DEBUG] About to use window.fetchProjectSupply, typeof:', typeof window.fetchProjectSupply);
      // Fetch current supply from on-chain
      if (project.projectId && currentSupplySpan) {
        window.fetchProjectSupply(project.projectId).then(supply => {
          currentSupplySpan.textContent = supply.current;
          // Disable mint button if sold out
          const mintBtn = mintForm ? mintForm.querySelector('button[type="submit"]') : null;
          const isSoldOut = supply.current >= supply.max;
          const hasUserReachedMintLimit = false;
          if (mintBtn) {
            if (isSoldOut) {
              mintBtn.disabled = true;
              mintBtn.innerHTML = '<span style="color:red;">Sold Out</span>';
            } else if (hasUserReachedMintLimit) {
              mintBtn.disabled = true;
              mintBtn.innerHTML = '<span style="color:orange;">You reached your mint limit</span>';
            }
          }
        });
      }
      if (mintForm) {
        mintForm.onsubmit = async (e) => {
          e.preventDefault();
          if (!mintAmountInput) return;
          mintErrorMsg.style.display = 'none';
          const amount = parseInt(mintAmountInput.value, 10);
          const maxMint = parseInt(project.maxMint, 10);
          const totalSupply = project.nftMetaCIDs.length;
          let supply = { current: 0, max: 0 };
          if (project.projectId) {
            supply = await window.fetchProjectSupply(project.projectId);
          }
          const available = totalSupply - supply.current;
          if (amount > maxMint) {
            mintErrorMsg.textContent = `Max mint is ${maxMint}`;
            mintErrorMsg.style.display = '';
            return;
          }
          if (amount > available) {
            mintErrorMsg.textContent = `Only ${available} NFT(s) left to mint.`;
            mintErrorMsg.style.display = '';
            return;
          }
          // Proceed to mint 'amount' NFTs sequentially
          for (let i = 0; i < amount; i++) {
            let projectId = project.projectId;
            const nextProjectId = window.nextProjectId ? Number(window.nextProjectId) : 2;
            if (projectId === undefined || projectId === null || isNaN(Number(projectId)) || Number(projectId) < 1 || Number(projectId) >= nextProjectId || !project.onChain) {
              console.error('[ERROR] projectId is missing, invalid, not on-chain, or project not on-chain:', projectId, project);
              showMintProgress('Error: This project does not exist on-chain or is not mintable.', true);
              return;
            }
            projectId = Number(projectId);
            const mintPrice = project.mintPrice;
            const metadataIndex = supply.current + i; // Sequential index
            // --- DEBUG LOG ---
            console.log('[MINT DEBUG] Attempting mint:', {
              projectId,
              metadataIndex,
              currentSupply: supply.current,
              maxSupply: supply.max,
              amount,
              i,
              mintPrice
            });
            try {
              await mintNFT(projectId, metadataIndex, mintPrice);
            } catch (err) {
              mintErrorMsg.textContent = 'Minting failed: ' + (err.message || err);
              mintErrorMsg.style.display = '';
              break;
            }
          }
        };
      }
    }, 0);
  };

  // Call renderLaunchesProjects on page load and after project changes
  if (typeof window.renderLaunchesProjectsInterval === 'undefined') {
    window.renderLaunchesProjectsInterval = setInterval(renderLaunchesProjects, 2000);
  }

  // Global renderMyProjects function
  function renderMyProjects() {
    const container = document.getElementById('myProjectsGrid');
    if (!container) return;
    const connectedAddress = getConnectedWalletAddress();
    if (!connectedAddress) {
      container.innerHTML = '<div class="alert alert-warning">Please connect your wallet to view your projects.</div>';
      return;
    }
    const myProjects = window.projects ? window.projects.filter(p => p.creator && p.creator.toLowerCase() === connectedAddress.toLowerCase()) : [];
    if (myProjects.length === 0) {
      container.innerHTML = '<div class="alert alert-info">You haven\'t created any projects yet. Create one above!</div>';
      return;
    }
    container.innerHTML = `<h4 class="mb-3">My Projects</h4>
      <div class="row g-4">
        ${myProjects.map(project => `
          <div class="col-md-6 col-lg-4 mb-4">
            <div class="card h-100 shadow-sm" style="cursor:pointer;" onclick="window.showMyProjectDetail(${project.id})">
              <img src="${project.bannerURL}" class="card-img-top" style="height: 200px; object-fit: cover;">
              <div class="card-body">
                <h5 class="card-title">${project.name}</h5>
                <p class="card-text">${project.desc}</p>
                <p class="card-text"><small class="text-muted">Launch: ${project.launchDate} | Status: ${project.status}</small></p>
              </div>
            </div>
          </div>
        `).join('')}
      </div>`;
  }
  window.renderMyProjects = renderMyProjects;

  // Show project details modal for My Projects
  window.showMyProjectDetail = function(projectId) {
    const project = window.projects.find(p => p.id === projectId);
    if (!project) return;
    const modal = new bootstrap.Modal(document.getElementById('launchProjectDetailModal'));
    const content = document.getElementById('launchProjectDetailContent');
    // Check if user is the creator
    const connectedAddress = getConnectedWalletAddress();
    const isCreator = connectedAddress && project.creator && project.creator.toLowerCase() === connectedAddress.toLowerCase();
    // Only show edit/upload/delete buttons if user is the creator
    const actionButtons = isCreator ? `
      <div class="d-flex gap-2 mt-3">
        <button class="btn btn-outline-primary btn-sm" onclick="editMyProject('${project.id}')">Edit Project</button>
        <button class="btn btn-outline-success btn-sm" onclick="uploadMyProjectMetadata('${project.id}')">Upload NFT</button>
        <button class="btn btn-outline-danger btn-sm" onclick="deleteProject('${project.id}', '${project.projectId || ''}')">Delete Project</button>
      </div>
    ` : '';
    let html = `
      <div class="row">
        <div class="col-md-7 order-md-2">
          <h4>${project.name}</h4>
          <p>${project.desc}</p>
          <p><strong>Launch Date:</strong> ${project.launchDate ? project.launchDate.split('T')[0] : ''}</p>
          <p><strong>Time:</strong> ${project.launchDate ? (project.launchDate.split('T')[1] ? project.launchDate.split('T')[1].slice(0,5) : '') : ''}</p>
          <p><strong>End Date:</strong> ${project.endDate ? project.endDate.split('T')[0] : ''}</p>
          <p><strong>End Time:</strong> ${project.endDate ? (project.endDate.split('T')[1] ? project.endDate.split('T')[1].slice(0,5) : '') : ''}</p>
          <p><strong>Mint Price:</strong> ${project.mintPrice} ETH</p>
          <p><strong>Max Mint:</strong> ${project.maxMint}</p>
          <p><strong>Creator:</strong> <a href="https://etherscan.io/address/${project.creator}" target="_blank">${project.creator}</a></p>
          ${actionButtons}
        </div>
        <div class="col-md-5 order-md-1">
          <img src="${project.bannerURL}" class="img-fluid rounded mb-3" style="max-height:200px;">
        </div>
      </div>
      <hr>
      <div><strong>NFTs to be released:</strong></div>
      <div id="launchNFTsPreview" class="row g-3 mt-2"></div>
    `;
    content.innerHTML = html;
    setSelectedProject(project);
    // Always show details section when opening
    if (document.getElementById('projectInfoSection')) {
      document.getElementById('projectInfoSection').style.display = '';
    }
    if (document.getElementById('editProjectForm')) {
      document.getElementById('editProjectForm').style.display = 'none';
    }
    if (document.getElementById('uploadNFTSection')) {
      document.getElementById('uploadNFTSection').style.display = 'none';
    }
    if (document.getElementById('backProjectDetailModalBtn')) {
      document.getElementById('backProjectDetailModalBtn').style.display = 'none';
    }
    // Render NFT previews with images and attributes
    const previewDiv = document.getElementById('launchNFTsPreview');
    if (project.nftMetaCIDs && project.nftMetaCIDs.length > 0) {
      previewDiv.innerHTML = '';
      for (let i = 0; i < project.nftMetaCIDs.length; i++) {
        const cid = project.nftMetaCIDs[i];
        const url = `https://gateway.lighthouse.storage/ipfs/${cid}`;
        try {
          fetch(url).then(resp => resp.json()).then(meta => {
            previewDiv.innerHTML += `
              <div class=\"col-md-4 mb-2\">
                <div class=\"card h-100\">
                  <img src=\"${meta.image ? meta.image.replace('ipfs://', 'https://gateway.lighthouse.storage/ipfs/') : ''}\" class=\"card-img-top nft-thumb\" style=\"max-height:100px;object-fit:cover;cursor:pointer;\" onclick=\"showNFTDetail('${cid}')\">
                  <div class=\"card-body p-2\">
                    <h6 class=\"card-title mb-1\">${meta.name || 'NFT #' + (i+1)}</h6>
                    <div class=\"small text-muted mb-1\">${meta.description || ''}</div>
                    ${meta.attributes ? `<div class=\"mt-1 small\">${meta.attributes.map(attr => `<span class='badge bg-secondary me-1'>${attr.trait_type || ''}: ${attr.value || ''}</span>`).join('')}</div>` : ''}
                    <a href=\"${url}\" target=\"_blank\" class=\"small\">View Metadata</a>
                  </div>
                </div>
              </div>
            `;
          });
        } catch (e) {
          previewDiv.innerHTML += `<div class=\"col-12 alert alert-warning\">Could not load metadata for CID: ${cid}</div>`;
        }
      }
    } else {
      previewDiv.innerHTML = '<div class="col-12 text-muted">No NFT metadata uploaded yet.</div>';
    }
    // Attach mint button handler for random NFT minting
    if (!isCreator && project.status === 'Launched') {
      const now = new Date();
      const launch = new Date(project.launchDate);
      const end = project.endDate ? new Date(project.endDate) : launch;
      const isLive = launch <= now && now <= end;
      if (isLive && project.nftMetaCIDs && project.nftMetaCIDs.length && project.onChain) {
        setTimeout(() => {
          const btn = document.getElementById('modalMintBtn');
          if (btn) {
            window.fetchProjectSupply(project.projectId).then(supply => {
              if (supply.current >= supply.max) {
                btn.disabled = true;
                btn.innerHTML = '<span style="color:red;">Sold Out</span> <span style="font-size:1.2em;">&#128721;</span>';
              }
            });
            btn.onclick = async (e) => {
              e.stopPropagation();
              let projectId = project.projectId;
              const nextProjectId = window.nextProjectId ? Number(window.nextProjectId) : 2;
              if (projectId === undefined || projectId === null || isNaN(Number(projectId)) || Number(projectId) < 1 || Number(projectId) >= nextProjectId || !project.onChain) {
                console.error('[ERROR] projectId is missing, invalid, not on-chain, or project not on-chain:', projectId, project);
                showMintProgress('Error: This project does not exist on-chain or is not mintable.', true);
                return;
              }
              projectId = Number(projectId);
              const mintPrice = project.mintPrice;
              // Fetch current supply for sequential index
              const supply = await window.fetchProjectSupply(projectId);
              const metadataIndex = supply.current;
              // --- DEBUG LOG ---
              console.log('[MINT DEBUG] Attempting single mint:', {
                projectId,
                metadataIndex,
                currentSupply: supply.current,
                maxSupply: supply.max,
                mintPrice
              });
              await mintNFT(projectId, metadataIndex, mintPrice);
            };
          }
        }, 0);
      }
    }
    modal.show();
  };

  // Edit My Project function
  window.editMyProject = function(projectId) {
    console.log('[DEBUG] editMyProject called for projectId:', projectId);
    const project = window.projects.find(p => p.id == projectId);
    if (!project) return;

    const launchModalEl = document.getElementById('launchProjectDetailModal');
    const detailModalEl = document.getElementById('projectDetailModal');
    const launchModal = bootstrap.Modal.getInstance(launchModalEl);

    // Remove any previous handlers
    launchModalEl.removeEventListener('hidden.bs.modal', showDetailModalAfterHide);
    launchModalEl.removeEventListener('hidden.bs.modal', showUploadSectionAfterHide);

    setSelectedProject(project);

    showDetailModalAfterHide = function() {
      console.log('[DEBUG] hidden.bs.modal fired for editMyProject');
      launchModalEl.removeEventListener('hidden.bs.modal', showDetailModalAfterHide);
      const detailModal = new bootstrap.Modal(detailModalEl);
      detailModal.show();
      showEditProjectSection(); // Ensure the edit section is shown
      setTimeout(() => {
        const closeBtn = document.querySelector('#projectDetailModal .btn-close');
        if (closeBtn) closeBtn.focus();
      }, 10);
    };
    launchModalEl.addEventListener('hidden.bs.modal', showDetailModalAfterHide);

    // Move focus to a safe element before hiding the modal
    const navHome = document.getElementById('navHome');
    if (navHome) navHome.focus();
    else document.body.focus();
    if (launchModal) launchModal.hide();
  };

  // Upload metadata for My Project
  window.uploadMyProjectMetadata = function(projectId) {
    console.log('[DEBUG] uploadMyProjectMetadata called for projectId:', projectId);
    const project = window.projects.find(p => p.id == projectId);
    if (!project) return;

    const launchModalEl = document.getElementById('launchProjectDetailModal');
    const detailModalEl = document.getElementById('projectDetailModal');
    const launchModal = bootstrap.Modal.getInstance(launchModalEl);

    // Remove any previous handlers
    launchModalEl.removeEventListener('hidden.bs.modal', showDetailModalAfterHide);
    launchModalEl.removeEventListener('hidden.bs.modal', showUploadSectionAfterHide);

    setSelectedProject(project);

    showUploadSectionAfterHide = function() {
      console.log('[DEBUG] hidden.bs.modal fired for uploadMyProjectMetadata');
      launchModalEl.removeEventListener('hidden.bs.modal', showUploadSectionAfterHide);
      const detailModal = new bootstrap.Modal(detailModalEl);
      detailModal.show();
      showUploadNFTSection(); // Ensure the upload section is shown
      setTimeout(() => {
        const closeBtn = document.querySelector('#projectDetailModal .btn-close');
        if (closeBtn) closeBtn.focus();
      }, 10);
    };
    launchModalEl.addEventListener('hidden.bs.modal', showUploadSectionAfterHide);

    // Move focus to a safe element before hiding the modal
    const navHome = document.getElementById('navHome');
    if (navHome) navHome.focus();
    else document.body.focus();
    if (launchModal) launchModal.hide();
  };

  // Helper to show/hide modal sections
  function showProjectDetailSection() {
    document.getElementById('projectInfoSection').style.display = '';
    document.getElementById('editProjectForm').style.display = 'none';
    document.getElementById('uploadNFTSection').style.display = 'none';
    document.getElementById('backProjectDetailModalBtn').style.display = 'none';
  }
  function showEditProjectSection() {
    // Always open the modal
    const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('projectDetailModal'));
    modal.show();
    document.getElementById('projectInfoSection').style.display = 'none';
    document.getElementById('editProjectForm').style.display = '';
    document.getElementById('uploadNFTSection').style.display = 'none';
    document.getElementById('backProjectDetailModalBtn').style.display = '';

    // Populate edit form fields with selectedProject data
    if (selectedProject) {
      document.getElementById('editProjectName').value = selectedProject.name || '';
      document.getElementById('editProjectDesc').value = selectedProject.desc || '';
      document.getElementById('editBannerPreview').src = selectedProject.bannerURL || '';
      document.getElementById('editLaunchDate').value = selectedProject.launchDate || '';
      document.getElementById('editMintPrice').value = selectedProject.mintPrice || '';
      document.getElementById('editMaxMint').value = selectedProject.maxMint || '';
      document.getElementById('editProjectBanner').value = '';
      document.getElementById('editEndDate').value = selectedProject.endDate || '';
    }
    // Move focus to close button in new modal section
    setTimeout(() => {
      const closeBtn = document.querySelector('#projectDetailModal .btn-close');
      if (closeBtn) closeBtn.focus();
    }, 10);
  }
  function showUploadNFTSection() {
    // Always open the modal
    const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('projectDetailModal'));
    modal.show();
    document.getElementById('projectInfoSection').style.display = 'none';
    document.getElementById('editProjectForm').style.display = 'none';
    document.getElementById('uploadNFTSection').style.display = '';
    document.getElementById('backProjectDetailModalBtn').style.display = '';
    // Move focus to close button in new modal section
    setTimeout(() => {
      const closeBtn = document.querySelector('#projectDetailModal .btn-close');
      if (closeBtn) closeBtn.focus();
    }, 10);
  }

  // Back button handler for projectDetailModal
  const backBtn = document.getElementById('backProjectDetailModalBtn');
  if (backBtn) {
    backBtn.onclick = function() {
      const detailModalEl = document.getElementById('projectDetailModal');
      const launchModalEl = document.getElementById('launchProjectDetailModal');
      const detailModal = bootstrap.Modal.getInstance(detailModalEl);
      // Handler to show the launch modal after detail modal is hidden
      function showLaunchModalAfterHide() {
        detailModalEl.removeEventListener('hidden.bs.modal', showLaunchModalAfterHide);
        // Reopen the launch modal with the current selectedProject
        if (selectedProject) {
          window.showMyProjectDetail(selectedProject.id);
        }
      }
      detailModalEl.addEventListener('hidden.bs.modal', showLaunchModalAfterHide);
      if (detailModal) detailModal.hide();
    };
  }

  // Edit Project button handler (for modal UI, not the card)
  const editProjectBtn = document.getElementById('editProjectBtn');
  if (editProjectBtn) {
    editProjectBtn.onclick = function() {
      showEditProjectSection();
    };
  }
  // Upload NFT button handler (for modal UI, not the card)
  const uploadNFTBtn = document.getElementById('uploadNFTBtn');
  if (uploadNFTBtn) {
    uploadNFTBtn.onclick = function() {
      showUploadNFTSection();
    };
  }

  // When opening the modal for details, always show details section
  // (You may need to call showProjectDetailSection() in your showMyProjectDetail logic)

  // Accessibility fix: when projectDetailModal is about to be hidden, move focus out if needed
  const projectDetailModalEl = document.getElementById('projectDetailModal');
  if (projectDetailModalEl) {
    projectDetailModalEl.addEventListener('hide.bs.modal', function() {
      setTimeout(() => {
        if (projectDetailModalEl.contains(document.activeElement)) {
          document.activeElement.blur();
          // Optionally, move focus to a safe element (e.g., navHome)
          const navHome = document.getElementById('navHome');
          if (navHome) navHome.focus();
        }
      }, 10);
    });
  }

  window.showEditProjectSection = showEditProjectSection;
  window.showUploadNFTSection = showUploadNFTSection;

  // Debug: Check if window.onChainProjects and window.deleteProject are defined after DOMContentLoaded
  console.log('[DEBUG] After DOMContentLoaded: window.onChainProjects:', typeof window.onChainProjects, 'window.deleteProject:', typeof window.deleteProject);

// Lighthouse Upload via Backend API
async function uploadToLighthouse(files) {
  try {
    let filesArray = files;
    if (files instanceof FileList) {
      filesArray = Array.from(files);
    } else if (!Array.isArray(files)) {
      filesArray = [files];
    }
    filesArray = filesArray.filter(f => f instanceof File);
    if (!filesArray.length) throw new Error('No valid File objects to upload');
    const maxSize = 100 * 1024 * 1024; // 100MB limit
    for (const f of filesArray) {
      if (f.size > maxSize) throw new Error('File too large: ' + f.name);
      }
      const formData = new FormData();
    filesArray.forEach((file) => { formData.append('files', file); });
    const response = await fetch('/api/upload', { method: 'POST', body: formData });
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Upload failed: ${response.status} - ${errorText}`);
    }
        const result = await response.json();
        return result.data.Hash;
  } catch (err) {
    throw new Error('Upload failed: ' + err.message);
  }
}

// Ethers.js Mint (updated for mintFromProject)
async function mintNFT(projectId, metadataIndex, mintPriceEth) {
  console.log('🔍 DEBUG: mintNFT called with projectId:', projectId, 'metadataIndex:', metadataIndex, 'mintPrice:', mintPriceEth);
  if (!window.ethereum) {
    console.error('❌ MetaMask not found');
    throw new Error('MetaMask not found');
  }
  console.log('✅ MetaMask found');
  const provider = new ethers.providers.Web3Provider(window.ethereum);
  const signer = provider.getSigner();
  console.log('✅ Provider and signer created');
  const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
  console.log('📋 Contract address:', contractAddress);
  const contractABI = [
    {
      "inputs": [
        { "internalType": "uint256", "name": "projectId", "type": "uint256" },
        { "internalType": "uint256", "name": "metadataIndex", "type": "uint256" }
      ],
      "name": "mintFromProject",
      "outputs": [],
      "stateMutability": "payable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "nextProjectId",
      "outputs": [{ "internalType": "uint256", "name": "", "type": "uint250" }],
      "stateMutability": "view",
      "type": "function"
    }
  ];
  const contract = new ethers.Contract(contractAddress, contractABI, signer);
  console.log('✅ Contract instance created');
  try {
    // Ensure mintPriceEth is a number
    let mintPriceNum = Number(mintPriceEth);
    if (isNaN(mintPriceNum) || mintPriceNum <= 0) {
      throw new Error('Invalid mint price: ' + mintPriceEth);
    }
    // Convert mintPrice from ETH to wei
    const mintPriceWei = ethers.utils.parseEther(mintPriceNum.toString());
    showMintProgress('Sending mint transaction...');
    console.log('🚀 Calling contract.mintFromProject with:', projectId, metadataIndex, mintPriceWei.toString());
    const tx = await contract.mintFromProject(projectId, metadataIndex, { value: mintPriceWei });
    console.log('📝 Transaction sent:', tx.hash);
    showMintProgress('Waiting for transaction confirmation...');
    const receipt = await tx.wait();
    console.log('✅ Transaction confirmed:', receipt);
    showMintProgress('NFT minted on-chain!');
    console.log('🎉 NFT minted successfully!');
    // Automatically refresh wallet NFTs after mint
    await window.loadMyNFTs();
  } catch (error) {
    console.error('❌ Error in mintNFT:', error);
    showMintProgress('Minting failed: ' + error.message, true);
    throw error;
  }
}

// Create project on-chain (marketplace style)
async function createProjectOnChain(name, bannerURI, description, mintPrice, maxSupply, endDate) {
  console.log('🔍 DEBUG: createProjectOnChain called with:', { name, bannerURI, description, mintPrice, maxSupply, endDate });
  if (!window.ethereum) {
    console.error('❌ MetaMask not found');
    throw new Error('MetaMask not found');
  }
  console.log('✅ MetaMask found');
  const provider = new ethers.providers.Web3Provider(window.ethereum);
  const signer = provider.getSigner();
  console.log('✅ Provider and signer created');
  const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
  console.log('📋 Contract address:', contractAddress);
  const contractABI = [
    {
      "inputs": [
        { "internalType": "string", "name": "name", "type": "string" },
        { "internalType": "string", "name": "bannerURI", "type": "string" },
        { "internalType": "string", "name": "description", "type": "string" },
        { "internalType": "uint256", "name": "mintPrice", "type": "uint256" },
        { "internalType": "uint256", "name": "maxSupply", "type": "uint256" }
      ],
      "name": "createProject",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        { "internalType": "uint256", "name": "projectId", "type": "uint256" },
        { "internalType": "string[]", "name": "metadataURIs", "type": "string[]" }
      ],
      "name": "addMetadataToProject",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        { "internalType": "uint256", "name": "projectId", "type": "uint256" },
        { "internalType": "uint256", "name": "metadataIndex", "type": "uint256" }
      ],
      "name": "mintFromProject",
      "outputs": [],
      "stateMutability": "payable",
      "type": "function"
    },
    // Added missing nextProjectId function
    {
      "inputs": [],
      "name": "nextProjectId",
      "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }],
      "stateMutability": "view",
      "type": "function"
    }
  ];
  const contract = new ethers.Contract(contractAddress, contractABI, signer);
  console.log('✅ Contract instance created');
  try {
    // Convert mintPrice from ETH to wei and maxSupply to BigNumber
    const mintPriceWei = ethers.utils.parseEther(mintPrice.toString());
    const maxSupplyBN = ethers.BigNumber.from(maxSupply.toString());
    const tx = await contract.createProject(name, bannerURI, description, mintPriceWei, maxSupplyBN);
    console.log('📝 Transaction sent:', tx.hash);
    showMintProgress('Waiting for project creation confirmation...');
    const receipt = await tx.wait();
    console.log('✅ Project creation confirmed:', receipt);
    const nextProjectId = await contract.nextProjectId();
    const projectId = nextProjectId.sub(1);
    console.log('📊 Created project ID:', projectId.toString());
    showMintProgress('Project created on-chain! Ready to add metadata.');
    console.log('🎉 Project created successfully!');
    return projectId.toString();
  } catch (error) {
    console.error('❌ Error in createProjectOnChain:', error);
    console.error('❌ Error details:', {
      message: error.message,
      code: error.code,
      data: error.data
    });
    showMintProgress('Project creation failed: ' + error.message, true);
    throw error;
  }
}

async function connectWallet() {
  if (!window.ethereum) {
    alert('MetaMask not installed!');
    return;
  }
  try {
    const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
    const connectedAddress = accounts[0];
    window.connectedWalletAddress = connectedAddress;
    const navLaunch = document.getElementById('navLaunch');
    const navWallet = document.getElementById('navWallet');
    const walletAddressSpan = document.getElementById('walletAddress');
    const connectWalletBtn = document.getElementById('connectWalletBtn');
    if (navLaunch) navLaunch.classList.remove('d-none');
    if (navWallet) navWallet.classList.remove('d-none');
    if (walletAddressSpan) {
      walletAddressSpan.textContent = `${connectedAddress.slice(0, 6)}...${connectedAddress.slice(-4)}`;
      walletAddressSpan.style.display = '';
    }
    if (connectWalletBtn) connectWalletBtn.style.display = 'none';
    renderMyProjects();
    await checkOnChainProjects();
    await syncOnChainProjects(); // <--- ADDED
    await loadMyNFTs(); // <--- Automatically load NFTs after wallet connect
    console.log('✅ Wallet connected:', connectedAddress);
  } catch (err) {
    console.error('❌ Wallet connection failed:', err);
    alert('Wallet connection failed: ' + err.message);
  }
}

// Helper function to get connected wallet address
function getConnectedWalletAddress() {
  // This will be set when wallet is connected
  return window.connectedWalletAddress;
}

// Clear all projects (for cleaning up dummy projects)
function clearAllProjects() {
  if (confirm('Are you sure you want to delete ALL projects? This will clear all projects from localStorage.')) {
    window.projects = [];
    localStorage.setItem('projects', JSON.stringify(window.projects));
    renderProjects();
    renderMyProjects();
    alert('All projects cleared!');
  }
}

// Check on-chain project state and sync
async function checkOnChainProjects() {
  try {
    console.log('🔍 Checking on-chain project state...');
    const provider = new ethers.providers.Web3Provider(window.ethereum);
    const signer = provider.getSigner();
    const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
    const contractABI = [
      { "inputs": [], "name": "nextProjectId", "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }], "stateMutability": "view", "type": "function" },
      { "inputs": [{ "internalType": "uint256", "name": "projectId", "type": "uint256" }], "name": "getProject", "outputs": [
        { "internalType": "address", "name": "creator", "type": "address" },
        { "internalType": "string", "name": "name", "type": "string" },
        { "internalType": "string", "name": "description", "type": "string" },
        { "internalType": "string", "name": "bannerURI", "type": "string" },
        { "internalType": "uint256", "name": "mintPrice", "type": "uint256" },
        { "internalType": "uint256", "name": "maxSupply", "type": "uint256" },
        { "internalType": "uint256", "name": "currentSupply", "type": "uint256" },
        { "internalType": "bool", "name": "exists", "type": "bool" },
        { "internalType": "bool", "name": "isActive", "type": "bool" }
      ], "stateMutability": "view", "type": "function" }
    ];
    const contract = new ethers.Contract(contractAddress, contractABI, signer);
    const nextProjectId = await contract.nextProjectId();
    window.nextProjectId = nextProjectId.toString(); // Store globally
    console.log('📊 On-chain nextProjectId:', nextProjectId.toString());
    if (nextProjectId.toString() === "1") {
      console.log('⚠️ No projects exist on-chain. You need to create a project first.');
      showMintProgress('No projects exist on-chain. Please create a project first.', true);
    } else {
      console.log('✅ Projects exist on-chain. You can mint NFTs.');
      showMintProgress('Projects exist on-chain. You can mint NFTs.');
    }
    return nextProjectId.toString();
  } catch (error) {
    console.error('❌ Error checking on-chain projects:', error);
    return "1";
  }
}

// Helper to open NFT detail modal
window.showNFTDetail = async function(cid) {
  const url = `https://gateway.lighthouse.storage/ipfs/${cid}`;
  let meta = null;
  try {
    const resp = await fetch(url);
    meta = await resp.json();
  } catch {
    meta = null;
  }
  document.getElementById('nftDetailImage').src = meta?.image ? meta.image.replace('ipfs://', 'https://gateway.lighthouse.storage/ipfs/') : '';
  document.getElementById('nftDetailName').textContent = meta?.name || '';
  document.getElementById('nftDetailDescription').textContent = meta?.description || '';
  document.getElementById('nftDetailMetadataLink').href = url;
  // Render attributes
  const attrDiv = document.getElementById('nftDetailAttributes');
  if (meta?.attributes && Array.isArray(meta.attributes)) {
    attrDiv.innerHTML = meta.attributes.map(attr => `<span class='badge bg-secondary me-1'>${attr.trait_type || ''}: ${attr.value || ''}</span>`).join('');
    } else {
    attrDiv.innerHTML = '';
  }
  const modal = new bootstrap.Modal(document.getElementById('nftDetailModal'));
  
  // Proper focus management
  const modalElement = document.getElementById('nftDetailModal');
  modalElement.addEventListener('shown.bs.modal', function() {
    const closeBtn = modalElement.querySelector('.btn-close');
    if (closeBtn) closeBtn.focus();
  });
  
  modalElement.addEventListener('hidden.bs.modal', function() {
    // Return focus to the element that opened the modal
    const triggerElement = document.querySelector(`[onclick*="showNFTDetail('${cid}')"]`);
    if (triggerElement) triggerElement.focus();
  });
  
  modal.show();
};

// Update renderLaunchesProjects to show NFT thumbnails with click
async function renderLaunchesProjects() {
  const container = document.getElementById('launchesProjects');
  if (!container) return;
  const now = new Date();
  // Use endDate if available, otherwise treat endDate as launchDate (single-mint window)
  const filteredProjects = (window.onChainProjects || []).filter(p => p.creator && p.creator !== 'null' && p.creator !== 'undefined' && p.creator !== 'Unknown' && p.status === 'Launched');
  // Only allow a project to appear in one section: Live > Upcoming > Past
  const live = filteredProjects.filter(p => {
    const launch = new Date(p.launchDate);
    const end = p.endDate ? new Date(p.endDate) : launch;
    return launch <= now && now <= end;
  });
  const liveIds = new Set(live.map(p => p.projectId));
  const upcoming = filteredProjects.filter(p => {
    const launch = new Date(p.launchDate);
    const end = p.endDate ? new Date(p.endDate) : launch;
    return new Date(p.launchDate) > now && !liveIds.has(p.projectId);
  });
  const upcomingIds = new Set(upcoming.map(p => p.projectId));
  const past = filteredProjects.filter(p => {
    const launch = new Date(p.launchDate);
    const end = p.endDate ? new Date(p.endDate) : launch;
    return now > end && !liveIds.has(p.projectId) && !upcomingIds.has(p.projectId);
  });

  async function renderSection(title, projectsList, showMintBtn) {
    const sectionId = title.replace(/\s+/g, '').toLowerCase();
    let html = `<h4 class="mb-3">${title}</h4>`;
    if (!projectsList.length) {
      html += `<div class='alert alert-info'>No ${title.toLowerCase()} projects.</div>`;
      return html;
    }
    const cards = await Promise.all(projectsList.map(async p => {
      // Fetch metadata for all NFTs
      let thumbs = [];
      let metas = [];
      if (p.nftMetaCIDs && p.nftMetaCIDs.length > 0) {
        thumbs = await Promise.all(p.nftMetaCIDs.map(async (cid) => {
          try {
            const url = `https://gateway.lighthouse.storage/ipfs/${cid}`;
            const resp = await fetch(url);
            const meta = await resp.json();
            metas.push(meta);
            return meta.image ? meta.image.replace('ipfs://', 'https://gateway.lighthouse.storage/ipfs/') : '';
          } catch {
            metas.push(null);
            return '';
          }
        }));
      }
      return `
        <div class="card mb-3 launches-fixed-card" style="background: #181a20; color: #fff; border-radius: 12px; border: 1px solid #23272f; box-shadow: none; font-family: inherit; font-size: 1rem; height: 200px; min-height: 200px; max-height: 200px; display: flex; flex-direction: row; align-items: stretch; overflow: hidden; cursor: pointer;" onclick="window.viewLaunchProject(${p.projectId})">
          <div style="width: 200px; height: 100%; flex-shrink: 0;">
            <img src="${p.bannerURL}" class="card-img-left" style="width: 100%; height: 100%; object-fit: cover; border-top-left-radius: 12px; border-bottom-left-radius: 12px;">
          </div>
          <div class="card-body d-flex flex-column justify-content-center" style="padding: 1.2rem; flex: 1 1 0;">
            <h5 class="card-title" style="font-weight: normal; color: #fff; font-size: 1.25rem; margin-bottom: 0.5em; font-family: inherit;">${p.name}</h5>
            <p class="card-text" style="color: #fff; font-size: 1rem; margin-bottom: 0.5em; font-family: inherit; font-weight: normal;">${p.desc}</p>
            <span id="countdown-${p.projectId}" style="color: #fff; font-size: 0.98rem; font-family: inherit; font-weight: normal; margin-bottom: 0.4em; display: block;" data-debug=""></span>
            <div style="display: flex; flex-direction: column; gap: 0.2em;">
              <span style="color: #fff; font-family: inherit; font-size: 1rem; font-weight: normal;">Launch Date: ${formatDateOnly(p.launchDate)}</span>
              <span style="color: #fff; font-family: inherit; font-size: 1rem; font-weight: normal;">Time: ${formatTimeOnly(p.launchDate)}</span>
              <span style="color: #fff; font-family: inherit; font-size: 1rem; font-weight: normal;">Mint Price: ${p.mintPrice} ETH</span>
              <span style="color: #fff; font-family: inherit; font-size: 1rem; font-weight: normal;">Max Supply: ${p.maxMint}</span>
              <span style="color: #fff; font-family: inherit; font-size: 1rem; font-weight: normal;">Creator: <a href="https://etherscan.io/address/${p.creator}" target="_blank" style="color: #fff; text-decoration: underline; font-family: inherit; font-size: 1rem; font-weight: normal;">${p.creator.slice(0,6)}...${p.creator.slice(-4)}</a></span>
            </div>
          </div>
        </div>
      `;
    }));
    html += `<div class="row g-4">${cards.join('')}</div>`;
    return html;
  }

  Promise.all([
    renderSection('Upcoming Launch', upcoming, false),
    renderSection('Live Now', live, true),
    renderSection('Past Project', past, false)
  ]).then(([upcomingHtml, liveHtml, pastHtml]) => {
    container.innerHTML = `${upcomingHtml}${liveHtml}${pastHtml}`;
  });
}

// Debug log for selectedProject state changes
function setSelectedProject(project) {
  selectedProject = project;
  console.log('[DEBUG] selectedProject set:', selectedProject);
}

// --- SYNC ON-CHAIN PROJECTS ---
async function syncOnChainProjects() {
  if (!window.ethereum) return;
  try {
    const provider = new ethers.providers.Web3Provider(window.ethereum);
    const signer = provider.getSigner();
    const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
    const contractABI = [
      { "inputs": [], "name": "nextProjectId", "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }], "stateMutability": "view", "type": "function" },
      { "inputs": [{ "internalType": "uint256", "name": "projectId", "type": "uint256" }], "name": "getProject", "outputs": [
        { "internalType": "address", "name": "creator", "type": "address" },
        { "internalType": "string", "name": "name", "type": "string" },
        { "internalType": "string", "name": "description", "type": "string" },
        { "internalType": "string", "name": "bannerURI", "type": "string" },
        { "internalType": "uint256", "name": "mintPrice", "type": "uint256" },
        { "internalType": "uint256", "name": "maxSupply", "type": "uint256" },
        { "internalType": "uint256", "name": "currentSupply", "type": "uint256" },
        { "internalType": "bool", "name": "exists", "type": "bool" },
        { "internalType": "bool", "name": "isActive", "type": "bool" }
      ], "stateMutability": "view", "type": "function" }
    ];
    const contract = new ethers.Contract(contractAddress, contractABI, signer);
    const nextProjectId = await contract.nextProjectId();
    window.nextProjectId = nextProjectId.toString();
    let onChainProjects = [];
    for (let i = 1; i < nextProjectId; i++) {
      try {
        const p = await contract.getProject(i);
        if (!p[7]) { // p[7] is 'exists'
          console.warn('[SYNC] Skipping project', i, 'because it does not exist on-chain.');
          continue;
        }
        // Try to merge in local metadata (nftMetaCIDs, nfts, status, endDate, launchDate)
        let localProjects = JSON.parse(localStorage.getItem('projects') || '[]');
        let local = localProjects.find(lp => lp.projectId != null && lp.projectId == i);
        let merged = {
          projectId: i,
          creator: p[0],
          name: p[1],
          desc: p[2],
          bannerURL: p[3],
          mintPrice: ethers.utils.formatEther(p[4]),
          maxMint: p[5].toString(),
          currentSupply: p[6].toString(),
          onChain: true,
          status: 'Draft', // default to Draft
          nftMetaCIDs: [],
          nfts: [],
          launchDate: local?.launchDate || '',
          endDate: local?.endDate || ''
        };
        if (local) {
          if (local.nftMetaCIDs) merged.nftMetaCIDs = local.nftMetaCIDs;
          if (local.nfts) merged.nfts = local.nfts;
          if (local.launchDate) merged.launchDate = local.launchDate;
          if (local.endDate) merged.endDate = local.endDate;
        }
        // Force status to 'Launched' if on-chain and has metadata
        if (merged.nftMetaCIDs && merged.nftMetaCIDs.length > 0) {
          merged.status = 'Launched';
        }
        onChainProjects.push(merged);
      } catch (e) {
        console.warn('[SYNC] Could not fetch on-chain project', i, e);
      }
    }
    // Assign and log only after building the array
    window.onChainProjects = onChainProjects;
    console.log('[SYNC] Final on-chain project list:', onChainProjects);
    debugPrintProjectNames();
    printAllOnChainProjectNames();
  } catch (e) {
    console.error('[SYNC] Error syncing on-chain projects:', e);
  }
}

// Debug function to print all on-chain and local project names for validation
function debugPrintProjectNames() {
  const onChain = window.onChainProjects || [];
  const local = JSON.parse(localStorage.getItem('projects') || '[]');
  console.log('[DEBUG] On-chain projects:');
  onChain.forEach(p => {
    console.log(`  [onChain] id: ${p.projectId}, name: ${p.name}, status: ${p.status}`);
  });
  console.log('[DEBUG] LocalStorage projects:');
  local.forEach(p => {
    console.log(`  [local] id: ${p.projectId}, name: ${p.name}, status: ${p.status}`);
  });
}

// Print all on-chain project names and IDs directly from the contract
async function printAllOnChainProjectNames() {
  if (!window.ethereum) return;
  try {
    const provider = new ethers.providers.Web3Provider(window.ethereum);
    const signer = provider.getSigner();
    const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
    const contractABI = [
      { "inputs": [], "name": "nextProjectId", "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }], "stateMutability": "view", "type": "function" },
      { "inputs": [{ "internalType": "uint256", "name": "projectId", "type": "uint256" }], "name": "getProject", "outputs": [
        { "internalType": "address", "name": "creator", "type": "address" },
        { "internalType": "string", "name": "name", "type": "string" },
        { "internalType": "string", "name": "description", "type": "string" },
        { "internalType": "string", "name": "bannerURI", "type": "string" },
        { "internalType": "uint256", "name": "mintPrice", "type": "uint256" },
        { "internalType": "uint256", "name": "maxSupply", "type": "uint256" },
        { "internalType": "uint256", "name": "currentSupply", "type": "uint256" },
        { "internalType": "bool", "name": "exists", "type": "bool" },
        { "internalType": "bool", "name": "isActive", "type": "bool" }
      ], "stateMutability": "view", "type": "function" }
    ];
    const contract = new ethers.Contract(contractAddress, contractABI, signer);
    const nextProjectId = await contract.nextProjectId();
    console.log('[ONCHAIN] All on-chain projects:');
    for (let i = 1; i < nextProjectId; i++) {
      try {
        const p = await contract.getProject(i);
        if (p[7]) { // exists
          console.log(`  [onChain] id: ${i}, name: ${p[1]}`);
        }
      } catch (e) {
        console.warn('[ONCHAIN] Could not fetch project', i, e);
      }
    }
  } catch (e) {
    console.error('[ONCHAIN] Error printing all on-chain project names:', e);
  }
}

// Register metadata CIDs on-chain for a project
async function addMetadataToProjectOnChain(projectId, metadataCIDs) {
  if (!window.ethereum) throw new Error('MetaMask not found');
  const provider = new ethers.providers.Web3Provider(window.ethereum);
  const signer = provider.getSigner();
  const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
  const contractABI = [
    {
      "inputs": [
        { "internalType": "uint256", "name": "projectId", "type": "uint256" },
        { "internalType": "string[]", "name": "metadataURIs", "type": "string[]" }
      ],
      "name": "addMetadataToProject",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    }
  ];
  const contract = new ethers.Contract(contractAddress, contractABI, signer);
  showMintProgress('Registering metadata on-chain...');
  const tx = await contract.addMetadataToProject(projectId, metadataCIDs);
  showMintProgress('Waiting for on-chain confirmation...');
  await tx.wait();
  showMintProgress('Metadata registered on-chain!');
  // Force localStorage project status to Launched
  forceProjectStatusLaunched(projectId);
  await syncOnChainProjects();
}

// Force localStorage and onChainProjects status to Launched for a given projectId
function forceProjectStatusLaunched(projectId) {
  // Update localStorage
  let projects = JSON.parse(localStorage.getItem('projects') || '[]');
  let changed = false;
  for (let i = 0; i < projects.length; i++) {
    if (projects[i].projectId == projectId) {
      projects[i].status = 'Launched';
      changed = true;
    }
  }
  if (changed) {
    localStorage.setItem('projects', JSON.stringify(projects));
    window.projects = projects;
  }
  // Update window.onChainProjects if already loaded
  if (window.onChainProjects) {
    for (let i = 0; i < window.onChainProjects.length; i++) {
      if (window.onChainProjects[i].projectId == projectId) {
        window.onChainProjects[i].status = 'Launched';
      }
    }
  }
}

// Helper: Remove localStorage draft after launch
function cleanUpLaunchedProject(projectId) {
  let projects = JSON.parse(localStorage.getItem('projects') || '[]');
  projects = projects.filter(p => p.projectId != projectId);
  localStorage.setItem('projects', JSON.stringify(projects));
}

// Update fetchAllOnChainProjects to use on-chain isProjectLaunched flag for status
async function fetchAllOnChainProjects() {
  if (!window.ethereum) return [];
  const provider = new ethers.providers.Web3Provider(window.ethereum);
  const signer = provider.getSigner();
  const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
  const contractABI = [
    { "inputs": [], "name": "nextProjectId", "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }], "stateMutability": "view", "type": "function" },
    { "inputs": [{ "internalType": "uint256", "name": "projectId", "type": "uint256" }], "name": "getProject", "outputs": [
      { "internalType": "address", "name": "creator", "type": "address" },
      { "internalType": "string", "name": "name", "type": "string" },
      { "internalType": "string", "name": "description", "type": "string" },
      { "internalType": "string", "name": "bannerURI", "type": "string" },
      { "internalType": "uint256", "name": "mintPrice", "type": "uint256" },
      { "internalType": "uint256", "name": "maxSupply", "type": "uint256" },
      { "internalType": "uint256", "name": "currentSupply", "type": "uint256" },
      { "internalType": "bool", "name": "exists", "type": "bool" },
      { "internalType": "bool", "name": "isActive", "type": "bool" }
    ], "stateMutability": "view", "type": "function" },
    { "inputs": [{ "internalType": "uint256", "name": "projectId", "type": "uint256" }], "name": "tokenURI", "outputs": [{ "internalType": "string", "name": "", "type": "string" }], "stateMutability": "view", "type": "function" },
    { "inputs": [{ "internalType": "uint256", "name": "projectId", "type": "uint256" }], "name": "isProjectLaunched", "outputs": [{ "internalType": "bool", "name": "", "type": "bool" }], "stateMutability": "view", "type": "function" }
  ];
  const contract = new ethers.Contract(contractAddress, contractABI, signer);
  const nextProjectId = await contract.nextProjectId();
  let projects = [];
  for (let i = 1; i < nextProjectId; i++) {
    try {
      const p = await contract.getProject(i);
      if (!p[7]) continue; // skip if not exists
      // Fetch metadata from tokenURI
      let metadata = {};
      try {
        const tokenUri = await contract.tokenURI(i);
        const url = tokenUri.replace('ipfs://', 'https://gateway.lighthouse.storage/ipfs/');
        const resp = await fetch(url);
        metadata = await resp.json();
      } catch {}
      // Fetch on-chain launch status
      let launched = false;
      try {
        launched = await contract.isProjectLaunched(i);
      } catch {}
      projects.push({
        projectId: i,
        creator: p[0],
        name: p[1],
        desc: p[2],
        bannerURL: p[3],
        mintPrice: ethers.utils.formatEther(p[4]),
        maxMint: p[5].toString(),
        currentSupply: p[6].toString(),
        onChain: true,
        status: launched ? 'Launched' : 'Draft',
        metadata
      });
    } catch {}
  }
  return projects;
}

// After successful on-chain metadata registration, call cleanUpLaunchedProject(projectId)
// ... existing code ...


// Helper: Compute floor price for a project by checking all listed NFTs
async function getProjectFloorPrice(projectId) {
  // You need to fetch all tokenIds for the project and check their listing prices
  // This assumes you have a contract function tokensOfProject(projectId) and priceOf(tokenId), isForSale(tokenId)
  const provider = new ethers.providers.Web3Provider(window.ethereum);
  const signer = provider.getSigner();
  const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
  const contractABI = [
    { "inputs": [{ "internalType": "uint256", "name": "projectId", "type": "uint256" }], "name": "tokensOfProject", "outputs": [{ "internalType": "uint256[]", "name": "", "type": "uint256[]" }], "stateMutability": "view", "type": "function" },
    { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "priceOf", "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }], "stateMutability": "view", "type": "function" },
    { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "isForSale", "outputs": [{ "internalType": "bool", "name": "", "type": "bool" }], "stateMutability": "view", "type": "function" }
  ];
  const contract = new ethers.Contract(contractAddress, contractABI, signer);
  try {
    const tokenIds = await contract.tokensOfProject(projectId);
    let floor = null;
    for (let i = 0; i < tokenIds.length; i++) {
      const tokenId = tokenIds[i];
      const listed = await contract.isForSale(tokenId);
      if (listed) {
        const price = await contract.priceOf(tokenId);
        const priceEth = Number(ethers.utils.formatEther(price));
        if (floor === null || priceEth < floor) floor = priceEth;
      }
    }
    return floor;
  } catch (e) {
    return null;
  }
}

// --- PATCH: Fetch and display NFTs for sale with floor price, sorted ---
async function fetchAllListings() {
  console.log('[DEBUG] fetchAllListings called');
  if (!window.ethereum) return [];
  const provider = new ethers.providers.Web3Provider(window.ethereum);
  const signer = provider.getSigner();
  const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
  const contractABI = [
    { "inputs": [], "name": "totalSupply", "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }], "stateMutability": "view", "type": "function" },
    { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "tokenURI", "outputs": [{ "internalType": "string", "name": "", "type": "string" }], "stateMutability": "view", "type": "function" },
    { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "isForSale", "outputs": [{ "internalType": "bool", "name": "", "type": "bool" }], "stateMutability": "view", "type": "function" },
    { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "priceOf", "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }], "stateMutability": "view", "type": "function" }
  ];
  const contract = new ethers.Contract(contractAddress, contractABI, signer);
  const totalSupply = await contract.totalSupply();
  const listings = [];
  for (let tokenId = 1; tokenId <= totalSupply; tokenId++) {
    try {
      const forSale = await contract.isForSale(tokenId);
      let price = null;
      if (forSale) {
        price = await contract.priceOf(tokenId);
      }
      console.log(`[DEBUG] TokenId: ${tokenId}, forSale: ${forSale}, price: ${price ? price.toString() : 'N/A'}`);
      const tokenURI = await contract.tokenURI(tokenId);
      const metadata = await fetch(ipfsToHttp(tokenURI)).then(r => r.json());
      listings.push({ tokenId, forSale, price, metadata });
    } catch (e) {
      console.warn('[DEBUG] Error fetching token', tokenId, e);
    }
  }
  // Sort: listed (by price asc) first, then unlisted
  const listed = listings.filter(l => l.forSale).sort((a, b) => a.price.sub(b.price));
  const unlisted = listings.filter(l => !l.forSale);
  const result = [...listed, ...unlisted];
  console.log('[DEBUG] fetchAllListings returning', result);
  return result;
}

// --- PATCH: Render homepage/explore with floor price and sorted NFTs ---
async function renderHomeAndExplore() {
  console.log('[DEBUG] renderHomeAndExplore called');
  const listings = await fetchAllListings();
  console.log('[DEBUG] Listings for renderHomeAndExplore:', listings);
  // Find floor price (lowest listed price)
  const floor = listings.filter(l => l.forSale).reduce((min, l) => {
    const priceEth = Number(ethers.utils.formatEther(l.price));
    return min === null || priceEth < min ? priceEth : min;
  }, null);
  // Render to homepage (collectionsGrid) and explore (exploreGrid)
  ["collectionsGrid", "exploreGrid"].forEach(containerId => {
    const container = document.getElementById(containerId);
    if (!container) return;
    if (listings.length === 0) {
      container.innerHTML = '<div class="alert alert-info">No NFTs found.</div>';
      return;
    }
    container.innerHTML = `
      <div class="mb-2"><strong>Floor Price:</strong> ${floor !== null ? floor + ' ETH' : 'N/A'}</div>
      <div class="row g-4">
        ${listings.map(l => `
          <div class="col-md-6 col-lg-4">
            <div class="card h-100 shadow-sm launches-card" style="cursor:pointer;">
              <img src="${ipfsToHttp(l.metadata.image)}" class="card-img-top" style="height: 200px; object-fit: cover;">
              <div class="card-body">
                <h5 class="card-title">${l.metadata.name || `NFT #${l.tokenId}`}</h5>
                <p class="card-text">${l.metadata.description || ''}</p>
                <p class="card-text mb-1"><small class="text-muted">Token ID: ${l.tokenId}</small></p>
                ${l.forSale ? `<div class="text-success">For Sale: ${Number(ethers.utils.formatEther(l.price))} ETH</div>` : '<div class="text-muted">Not for sale</div>'}
                <a href="${ipfsToHttp(l.tokenURI)}" target="_blank" class="btn btn-sm btn-outline-primary mt-2">View Metadata</a>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  });
}
window.renderHomeAndExplore = renderHomeAndExplore;

// --- NEW: Project Card Grid for Home Page ---
async function fetchAllProjectsWithStats() {
  console.log('[DEBUG] fetchAllProjectsWithStats called');
  if (!window.ethereum) return [];
  const provider = new ethers.providers.Web3Provider(window.ethereum);
  const signer = provider.getSigner();
  const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
  const contractABI = [
    { "inputs": [], "name": "nextProjectId", "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }], "stateMutability": "view", "type": "function" },
    { "inputs": [{ "internalType": "uint256", "name": "projectId", "type": "uint256" }], "name": "getProject", "outputs": [
      { "internalType": "address", "name": "creator", "type": "address" },
      { "internalType": "string", "name": "name", "type": "string" },
      { "internalType": "string", "name": "description", "type": "string" },
      { "internalType": "string", "name": "bannerURI", "type": "string" },
      { "internalType": "uint256", "name": "mintPrice", "type": "uint256" },
      { "internalType": "uint256", "name": "maxSupply", "type": "uint256" },
      { "internalType": "uint256", "name": "currentSupply", "type": "uint256" },
      { "internalType": "bool", "name": "exists", "type": "bool" },
      { "internalType": "bool", "name": "isActive", "type": "bool" }
    ], "stateMutability": "view", "type": "function" },
    { "inputs": [{ "internalType": "uint256", "name": "projectId", "type": "uint256" }], "name": "getProjectMetadataURIs", "outputs": [{ "internalType": "string[]", "name": "", "type": "string[]" }], "stateMutability": "view", "type": "function" }
  ];
  const contract = new ethers.Contract(contractAddress, contractABI, signer);
  const nextProjectId = await contract.nextProjectId();
  const projects = [];
  for (let projectId = 1; projectId < nextProjectId; projectId++) {
    try {
      const p = await contract.getProject(projectId);
      if (!p[7]) continue; // skip if not exists
      const metadataURIs = await contract.getProjectMetadataURIs(projectId);
      const floorPrice = await getProjectFloorPrice(projectId);
      console.log(`[DEBUG] On-chain ProjectId: ${projectId}, name: ${p[1]}, floorPrice: ${floorPrice}, totalSupply: ${metadataURIs.length}`);
      projects.push({
        projectId,
        creator: p[0],
        name: p[1],
        description: p[2],
        bannerURL: p[3],
        mintPrice: p[4],
        maxSupply: p[5],
        currentSupply: p[6],
        exists: p[7],
        isActive: p[8],
        metadataURIs,
        floorPrice,
        totalSupply: metadataURIs.length
      });
    } catch (e) {
      console.warn('[DEBUG] Error fetching project', projectId, e);
    }
  }
  // Merge with localStorage and debug differences
  const localProjects = JSON.parse(localStorage.getItem('projects') || '[]');
  projects.forEach((onChain, i) => {
    const local = localProjects.find(lp => lp.projectId == onChain.projectId);
    if (local) {
      console.log(`[DEBUG] Comparing on-chain projectId ${onChain.projectId} with local project`, local);
      // Check for missing or different fields
      ['nftMetaCIDs','status','launchDate','endDate'].forEach(field => {
        if (local[field] && !onChain[field]) {
          console.warn(`[DEBUG] Field '${field}' is present in local but missing on-chain for projectId ${onChain.projectId}`);
        } else if (local[field] && onChain[field] && JSON.stringify(local[field]) !== JSON.stringify(onChain[field])) {
          console.warn(`[DEBUG] Field '${field}' differs: local='${local[field]}', on-chain='${onChain[field]}' for projectId ${onChain.projectId}`);
        }
      });
    } else {
      console.log(`[DEBUG] No local project found for on-chain projectId ${onChain.projectId}`);
    }
  });
  // Merge in local fields as before
  for (let i = 0; i < projects.length; i++) {
    const local = localProjects.find(lp => lp.projectId == projects[i].projectId);
    if (local) {
      if (local.nftMetaCIDs) projects[i].nftMetaCIDs = local.nftMetaCIDs;
      if (local.status) projects[i].status = local.status;
      if (local.launchDate) projects[i].launchDate = local.launchDate;
      if (local.endDate) projects[i].endDate = local.endDate;
    }
  }
  // Sort by floor price (lowest to highest, N/A last)
  projects.sort((a, b) => {
    if (a.floorPrice === null && b.floorPrice === null) return 0;
    if (a.floorPrice === null) return 1;
    if (b.floorPrice === null) return -1;
    return a.floorPrice - b.floorPrice;
  });
  console.log('[DEBUG] fetchAllProjectsWithStats returning', projects);
  return projects;
}

window.fetchAllProjectsWithStats = fetchAllProjectsWithStats;

// --- NEW: Render Project Card Grid ---
async function renderProjectGrid() {
  console.log('[DEBUG] renderProjectGrid called');
  const projects = await fetchAllProjectsWithStats();
  console.log('[DEBUG] Projects for renderProjectGrid:', projects);
  const container = document.getElementById('projectGrid');
  if (!container) return;
  if (projects.length === 0) {
    container.innerHTML = '<div class="alert alert-info">No projects found.</div>';
    return;
  }
  container.innerHTML = `
    <div class="row g-4">
      ${projects.map(p => `
        <div class="col-md-6 col-lg-4">
          <div class="card h-100 shadow-sm project-card" style="cursor:pointer;" onclick="window.showProjectDetail(${p.projectId})">
            <img src="${p.bannerURL}" class="card-img-top" style="height: 200px; object-fit: cover;">
            <div class="card-body">
              <h5 class="card-title">${p.name}</h5>
              <p class="card-text">${p.description}</p>
              <p class="card-text mb-1"><small class="text-muted">Total Supply: ${p.totalSupply}</small></p>
              <p class="card-text mb-1"><small class="text-muted">Floor Price: ${p.floorPrice !== null ? p.floorPrice + ' ETH' : 'N/A'}</small></p>
            </div>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}
window.renderProjectGrid = renderProjectGrid;
// --- NEW: Project Detail Modal ---
if (!document.getElementById('projectDetailModal')) {
  const modalHtml = `
    <div class="modal fade" id="projectDetailModal" tabindex="-1" aria-labelledby="projectDetailModalLabel" aria-hidden="true">
      <div class="modal-dialog modal-lg modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title" id="projectDetailModalLabel">Project Details</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <div class="modal-body" id="projectDetailModalContent">
            <!-- Content will be injected here -->
          </div>
        </div>
      </div>
    </div>
  `;
  document.body.insertAdjacentHTML('beforeend', modalHtml);
}

// --- NEW: Show Project Detail Modal ---
window.showProjectDetail = async function(projectId) {
  // Hide all other modal sections (for My Projects modal)
  const infoSection = document.getElementById('projectInfoSection');
  const editForm = document.getElementById('editProjectForm');
  const uploadSection = document.getElementById('uploadNFTSection');
  if (infoSection) infoSection.style.display = 'none';
  if (editForm) editForm.style.display = 'none';
  if (uploadSection) uploadSection.style.display = 'none';

  // Style the modal for black background and blue outline
  const modalContent = document.querySelector('#projectDetailModal .modal-content');
  if (modalContent) {
    modalContent.style.backgroundColor = '#111';
    modalContent.style.border = '2px solid #2196f3';
    modalContent.style.boxShadow = '0 0 0 4px #2196f3 inset';
    modalContent.style.color = '#fff';
  }

  console.log('[DEBUG] showProjectDetail called for projectId:', projectId);
  const projects = await fetchAllProjectsWithStats();
  const project = projects.find(p => p.projectId == projectId);
  console.log('[DEBUG] Project found:', project);
  if (!project) return;

  // Fetch floor price dynamically if not present
  let floorPrice = project.floorPrice;
  if (typeof floorPrice === 'undefined' || floorPrice === null) {
    floorPrice = await getProjectFloorPrice(project.projectId);
  }

  // Get connected address
  let connectedAddress = null;
  if (window.ethereum) {
    try {
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      const signer = provider.getSigner();
      connectedAddress = (await signer.getAddress()).toLowerCase();
    } catch {}
  }
  
  // Prepare NFT cards
  const nfts = [];
  let hasInvalidMetadata = false;
  const metaCIDs = project.metadataURIs || project.nftMetaCIDs || [];
  console.log('[DEBUG] metaCIDs array:', metaCIDs, 'length:', metaCIDs.length);
  if (metaCIDs.length > 0) {
    const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
    const contractABI = [
      { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "isForSale", "outputs": [{ "internalType": "bool", "name": "", "type": "bool" }], "stateMutability": "view", "type": "function" },
      { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "priceOf", "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }], "stateMutability": "view", "type": "function" },
      { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "ownerOf", "outputs": [{ "internalType": "address", "name": "", "type": "address" }], "stateMutability": "view", "type": "function" },
      { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "buy", "outputs": [], "stateMutability": "payable", "type": "function" }
    ];
    let contract = null;
    if (window.ethereum) {
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      const signer = provider.getSigner();
      contract = new ethers.Contract(contractAddress, contractABI, signer);
    }
    for (let i = 0; i < metaCIDs.length; i++) {
      const uri = metaCIDs[i];
      let meta = null;
      let isForSale = false;
      let price = null;
      let owner = null;
      let tokenId = i + 1;
      if (uri) {
        try {
          if (contract) {
            isForSale = await contract.isForSale(tokenId);
            if (isForSale) price = await contract.priceOf(tokenId);
            owner = await contract.ownerOf(tokenId);
          }
          const url = ipfsToHttp(uri);
          const resp = await fetch(url);
          const text = await resp.text();
          try {
            meta = JSON.parse(text);
          } catch {
            meta = null;
            hasInvalidMetadata = true;
          }
        } catch {
          meta = null;
          hasInvalidMetadata = true;
        }
      } else {
        meta = null;
        hasInvalidMetadata = true;
      }
      nfts.push({ index: i, uri, meta, isForSale, price, owner, tokenId });
    }
  }
  // Modal content (view only, no edit/upload buttons)
  const content = document.getElementById('projectDetailModalContent');
  content.innerHTML = `
    <div class="row">
      <div class="col-md-5">
        <img src="${project.bannerURL}" class="img-fluid rounded mb-3" style="max-height:200px;">
      </div>
      <div class="col-md-7">
        <h4>${project.name}</h4>
        <p>${project.description}</p>
        <p><strong>Floor Price:</strong> ${floorPrice !== null && typeof floorPrice !== 'undefined' ? floorPrice + ' ETH' : 'N/A'}</p>
        <p><strong>Total Supply:</strong> ${metaCIDs.length}</p>
      </div>
    </div>
    <hr>
    <div><strong>NFTs in this project:</strong></div>
    ${hasInvalidMetadata ? '<div class="alert alert-warning">Some NFT metadata is missing or invalid.</div>' : ''}
    <div class="row g-3 mt-2">
      ${nfts.map(nft => {
        let buyBtn = '';
        if (nft.isForSale && connectedAddress && nft.owner && nft.owner.toLowerCase() !== connectedAddress) {
          buyBtn = `<button class=\"btn btn-sm btn-success mt-2\" onclick=\"window.buyNFT(${nft.tokenId}, ${project.projectId})\">Buy for ${nft.price ? Number(ethers.utils.formatEther(nft.price)) : '?'} ETH</button>`;
        } else if (nft.isForSale) {
          buyBtn = `<div class=\"text-success mt-2\">For Sale: ${nft.price ? Number(ethers.utils.formatEther(nft.price)) : '?'} ETH</div>`;
        }
        // Enlarge image on click
        const enlargeHandler = `window.enlargeNFTImage('${ipfsToHttp(nft.meta && nft.meta.image ? nft.meta.image : '')}', '${nft.meta && nft.meta.name ? nft.meta.name : ''}', '${nft.meta && nft.meta.description ? nft.meta.description : ''}', '${nft.uri}')`;
        if (nft.meta) {
          return `
            <div class=\"col-md-4 mb-2\">
              <div class=\"card h-100\">
                <img src=\"${ipfsToHttp(nft.meta.image)}\" class=\"card-img-top nft-thumb\" style=\"max-height:100px;object-fit:cover;cursor:pointer;\" onclick=\"${enlargeHandler}\">
                <div class=\"card-body p-2\">
                  <h6 class=\"card-title mb-1\">${nft.meta.name || 'NFT #' + (nft.index+1)}</h6>
                  <div class=\"small text-muted mb-1\">${nft.meta.description || ''}</div>
                  ${nft.meta.attributes && Array.isArray(nft.meta.attributes) ? `<div class='mt-1 small'>${nft.meta.attributes.map(attr => `<span class='badge bg-secondary me-1'>${attr.trait_type || ''}: ${attr.value || ''}</span>`).join('')}</div>` : ''}
                  <a href=\"${ipfsToHttp(nft.uri)}\" target=\"_blank\" class=\"small\">View Metadata</a>
                  ${buyBtn}
                </div>
              </div>
            </div>
          `;
        } else {
          return `
            <div class=\"col-md-4 mb-2\">
              <div class=\"card h-100\">
                <div class=\"card-body p-2\">
                  <h6 class=\"card-title mb-1\">NFT #${nft.index+1}</h6>
                  <div class=\"small text-muted mb-1\">Metadata not available</div>
                  <a href=\"${ipfsToHttp(nft.uri)}\" target=\"_blank\" class=\"small\">View Metadata</a>
                  ${buyBtn}
                </div>
              </div>
            </div>
          `;
        }
      }).join('')}
    </div>
  `;
  // Show modal
  const modal = new bootstrap.Modal(document.getElementById('projectDetailModal'));
  modal.show();
};

// --- NEW: Buy NFT logic ---
window.buyNFT = async function(tokenId, projectId) {
  console.log('[DEBUG] buyNFT called for tokenId:', tokenId, 'projectId:', projectId);
  if (!window.ethereum) {
    alert('MetaMask not found!');
    return;
  }
  try {
    const provider = new ethers.providers.Web3Provider(window.ethereum);
    const signer = provider.getSigner();
    const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
    const contractABI = [
      { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "priceOf", "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }], "stateMutability": "view", "type": "function" },
      { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "buy", "outputs": [], "stateMutability": "payable", "type": "function" }
    ];
    const contract = new ethers.Contract(contractAddress, contractABI, signer);
    const price = await contract.priceOf(tokenId);
    showMintProgress('Sending buy transaction...');
    const tx = await contract.buy(tokenId, { value: price });
    console.log('[DEBUG] Buy transaction sent:', tx.hash);
    showMintProgress('Waiting for confirmation...');
    await tx.wait();
    console.log('[DEBUG] Buy transaction confirmed');
    showMintProgress('NFT purchased!');
    await refreshProjectGridAndModal(projectId);
  } catch (err) {
    showMintProgress('Error buying NFT: ' + (err && err.message ? err.message : JSON.stringify(err)), true);
    console.error('[DEBUG] Error buying NFT:', err);
  }
};

// --- PATCH: Hide old NFT grid on homepage ---
const oldGrid = document.getElementById('collectionsGrid');
if (oldGrid) oldGrid.style.display = 'none';
// Render new project grid
renderProjectGrid();

// --- PATCH: Always refresh project grid after listing or buying ---
async function refreshProjectGridAndModal(projectId) {
  await renderProjectGrid();
  if (projectId) {
    await window.showProjectDetail(projectId);
  }
}

// Helper to enlarge NFT image in a modal
window.enlargeNFTImage = function(imageUrl, name, description, metadataUri) {
  let modal = document.getElementById('nftEnlargeModal');
  if (!modal) {
    const html = `
      <div class=\"modal fade\" id=\"nftEnlargeModal\" tabindex=\"-1\" aria-labelledby=\"nftEnlargeModalLabel\" aria-hidden=\"true\">
        <div class=\"modal-dialog modal-lg modal-dialog-centered\">
          <div class=\"modal-content\">
            <div class=\"modal-header\">
              <h5 class=\"modal-title\" id=\"nftEnlargeModalLabel\">NFT Preview</h5>
              <button type=\"button\" class=\"btn-close\" data-bs-dismiss=\"modal\" aria-label=\"Close\"></button>
            </div>
            <div class=\"modal-body text-center\">
              <img id=\"nftEnlargeImage\" class=\"img-fluid mb-3\" style=\"max-height:400px;\">
              <h5 id=\"nftEnlargeName\"></h5>
              <p id=\"nftEnlargeDescription\"></p>
              <a id=\"nftEnlargeMetadataLink\" href=\"#\" target=\"_blank\" class=\"btn btn-outline-primary btn-sm\">View Metadata JSON</a>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', html);
    modal = document.getElementById('nftEnlargeModal');
  }
  document.getElementById('nftEnlargeImage').src = imageUrl;
  document.getElementById('nftEnlargeName').textContent = name;
  document.getElementById('nftEnlargeDescription').textContent = description;
  document.getElementById('nftEnlargeMetadataLink').href = ipfsToHttp(metadataUri);
  const bsModal = new bootstrap.Modal(modal);
  bsModal.show();
};

}); // End of DOMContentLoaded

// Add a badge for listing status on project/NFT cards (example for project card, repeat for other relevant places)
// In the card rendering functions, add:
// Example:
// <div class="mt-1 small"><span class='badge bg-outline-primary status-badge ${isForSale ? 'bg-success' : 'bg-secondary'}'>${isForSale ? 'Listed' : 'Not Listed'}</span></div>
// ... existing code ...
// Add CSS for status badge if not present
if (!document.getElementById('statusBadgeStyle')) {
  const style = document.createElement('style');
  style.id = 'statusBadgeStyle';
  style.innerHTML = `.status-badge { border: 1px solid #2196f3; background: #e3f2fd; color: #1565c0; padding: 2px 8px; border-radius: 8px; font-size: 0.85em; margin-right: 4px; display: inline-block; } .status-badge.bg-success { background: #e8f5e9; color: #388e3c; border-color: #388e3c; } .status-badge.bg-secondary { background: #f5f5f5; color: #757575; border-color: #bdbdbd; }`;
  document.head.appendChild(style);
}
// ... existing code ...

// Move or define getProjectFloorPrice in the global scope before showNFTDetailModal
if (typeof window.getProjectFloorPrice !== 'function') {
  window.getProjectFloorPrice = async function(projectId) {
    // You can replace this with your actual implementation if needed
    // This is a fallback in case the function is missing
    try {
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      const signer = provider.getSigner();
      const contractAddress = "0x610178dA211FEF7D417bC0e6FeD39F05609AD788";
      const contractABI = [
        { "inputs": [{ "internalType": "uint256", "name": "projectId", "type": "uint256" }], "name": "tokensOfProject", "outputs": [{ "internalType": "uint256[]", "name": "", "type": "uint256[]" }], "stateMutability": "view", "type": "function" },
        { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "priceOf", "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }], "stateMutability": "view", "type": "function" },
        { "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }], "name": "isForSale", "outputs": [{ "internalType": "bool", "name": "", "type": "bool" }], "stateMutability": "view", "type": "function" }
      ];
      const contract = new ethers.Contract(contractAddress, contractABI, signer);
      const tokenIds = await contract.tokensOfProject(projectId);
      let floor = null;
      for (let i = 0; i < tokenIds.length; i++) {
        const tokenId = tokenIds[i];
        const listed = await contract.isForSale(tokenId);
        if (listed) {
          const price = await contract.priceOf(tokenId);
          const priceEth = Number(ethers.utils.formatEther(price));
          if (floor === null || priceEth < floor) floor = priceEth;
        }
      }
      return floor;
    } catch (e) {
      return null;
    }
  };
}

// --- Reusable function to render NFT cards for a project (with error handling) ---
async function renderProjectNFTCards(project) {
  let html = '';
  const metaCIDs = project.metadataURIs || project.nftMetaCIDs || [];
  for (let i = 0; i < metaCIDs.length; i++) {
    const cid = metaCIDs[i];
    let meta = null;
    try {
      const url = ipfsToHttp(cid);
      const resp = await fetch(url);
      meta = await resp.json();
    } catch {
      meta = null;
    }
    if (meta) {
      html += `
        <div class="col-md-4 mb-2">
          <div class="card h-100">
            <img src="${meta.image ? ipfsToHttp(meta.image) : ''}" class="card-img-top nft-thumb" style="max-height:100px;object-fit:cover;cursor:pointer;" onclick="showNFTDetail('${cid}')">
            <div class="card-body p-2">
              <h6 class="card-title mb-1">${meta.name || 'NFT #' + (i+1)}</h6>
              <div class="small text-muted mb-1">${meta.description || ''}</div>
              ${meta.attributes && Array.isArray(meta.attributes) ? `<div class='mt-1 small'>${meta.attributes.map(attr => `<span class='badge bg-secondary me-1'>${attr.trait_type || ''}: ${attr.value || ''}</span>`).join('')}</div>` : ''}
              <a href="${ipfsToHttp(cid)}" target="_blank" class="small">View Metadata</a>
            </div>
          </div>
        </div>
      `;
    } else {
      html += `
        <div class="col-md-4 mb-2">
          <div class="card h-100">
            <div class="card-body p-2">
              <h6 class="card-title mb-1">NFT #${i+1}</h6>
              <div class="small text-muted mb-1">Metadata not available</div>
              <a href="${ipfsToHttp(cid)}" target="_blank" class="small">View Metadata</a>
            </div>
          </div>
        </div>
      `;
    }
  }
  return html;
}
