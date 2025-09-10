// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";


/**
 * @title NFTCollection
 * @dev NFT contract using OpenZeppelin's ERC721URIStorage with marketplace functionality
 */
contract NFTCollection is ERC721URIStorage, Ownable {
    uint256 private _tokenIds;
    
    // Project struct and mappings
    struct Project {
        address creator;
        string name;
        string description;
        string bannerURI;
        uint256 mintPrice; // Price to mint each NFT
        uint256 maxSupply; // Maximum number of NFTs in this project
        uint256 currentSupply; // Current number of NFTs minted
        string[] metadataURIs; // Array of metadata URIs for this project
        uint256[] tokenIds; // Array of tokenIds minted in this project
        bool exists;
        bool isActive; // Whether the project is active for minting
    }
    
    uint256 public nextProjectId = 1;
    mapping(uint256 => Project) public projects;
    mapping(uint256 => uint256) public tokenProject; // tokenId => projectId
    mapping(uint256 => bool) public isProjectLaunched;
    
    // Marketplace functionality
    mapping(uint256 => uint256) public priceOf; // tokenId => price in wei
    mapping(uint256 => bool) public isForSale; // tokenId => sale status
    
    event ProjectCreated(uint256 indexed projectId, address indexed creator, string name, string bannerURI, uint256 mintPrice, uint256 maxSupply);
    event NFTMinted(uint256 indexed tokenId, uint256 indexed projectId, address indexed owner, string tokenURI);
    event NFTListed(uint256 indexed tokenId, uint256 price);
    event NFTSold(uint256 indexed tokenId, address indexed seller, address indexed buyer, uint256 price);
    event NFTBurned(uint256 indexed tokenId, address indexed owner);

    constructor() ERC721("MyNFT", "MNFT") Ownable(msg.sender) {}

    /**
     * @dev Create a new project/collection
     */
    function createProject(
        string memory name, 
        string memory bannerURI, 
        string memory description,
        uint256 mintPrice,
        uint256 maxSupply
    ) external {
        uint256 projectId = nextProjectId++;
        projects[projectId] = Project({
            creator: msg.sender,
            name: name,
            description: description,
            bannerURI: bannerURI,
            mintPrice: mintPrice,
            maxSupply: maxSupply,
            currentSupply: 0,
            metadataURIs: new string[](0),
            tokenIds: new uint256[](0), // <--- THIS LINE IS REQUIRED
            exists: true,
            isActive: true
        });
        emit ProjectCreated(projectId, msg.sender, name, bannerURI, mintPrice, maxSupply);
    }

    /**
     * @dev Add metadata URIs to a project (only creator can do this)
     */
    function addMetadataToProject(uint256 projectId, string[] memory metadataURIs) external {
        require(projects[projectId].exists, "Project does not exist");
        require(projects[projectId].creator == msg.sender, "Only creator can add metadata");
        require(projects[projectId].isActive, "Project is not active");
        
        Project storage project = projects[projectId];
        for (uint256 i = 0; i < metadataURIs.length; i++) {
            project.metadataURIs.push(metadataURIs[i]);
        }
        // Mark project as launched when metadata is registered
        isProjectLaunched[projectId] = true;
    }

    /**
     * @dev Mint an NFT from a project (anyone can mint by paying the price)
     */
    function mintFromProject(uint256 projectId, uint256 metadataIndex) external payable {
        require(projects[projectId].exists, "Project does not exist");
        require(projects[projectId].isActive, "Project is not active");
        require(metadataIndex < projects[projectId].metadataURIs.length, "Invalid metadata index");
        require(projects[projectId].currentSupply < projects[projectId].maxSupply, "Project is sold out");
        require(msg.value >= projects[projectId].mintPrice, "Insufficient payment");
        
        Project storage project = projects[projectId];
        
        _tokenIds += 1;
        uint256 newTokenId = _tokenIds;
        
        _safeMint(msg.sender, newTokenId);
        _setTokenURI(newTokenId, project.metadataURIs[metadataIndex]);
        
        // Add to project
        project.tokenIds.push(newTokenId);
        project.currentSupply += 1;
        tokenProject[newTokenId] = projectId;
        
        // Transfer payment to creator
        payable(project.creator).transfer(msg.value);
        
        emit NFTMinted(newTokenId, projectId, msg.sender, project.metadataURIs[metadataIndex]);
    }

    /**
     * @dev Get available metadata URIs for a project
     */
    function getProjectMetadataURIs(uint256 projectId) external view returns (string[] memory) {
        require(projects[projectId].exists, "Project does not exist");
        return projects[projectId].metadataURIs;
    }

    /**
     * @dev Get project details
     */
    function getProject(uint256 projectId) external view returns (
        address creator,
        string memory name,
        string memory description,
        string memory bannerURI,
        uint256 mintPrice,
        uint256 maxSupply,
        uint256 currentSupply,
        bool exists,
        bool isActive
    ) {
        Project memory project = projects[projectId];
        return (
            project.creator,
            project.name,
            project.description,
            project.bannerURI,
            project.mintPrice,
            project.maxSupply,
            project.currentSupply,
            project.exists,
            project.isActive
        );
    }

    /**
     * @dev Get all tokenIds under a project
     */
    function tokensOfProject(uint256 projectId) external view returns (uint256[] memory) {
        require(projects[projectId].exists, "Project does not exist");
        return projects[projectId].tokenIds;
    }

    /**
     * @dev Burn (destroy) an NFT. Only owner can burn.
     */
    function burn(uint256 tokenId) external {
        require(_isAuthorized(ownerOf(tokenId), msg.sender, tokenId), "Not owner or approved");
        
        uint256 projectId = tokenProject[tokenId];
        if (projectId > 0) {
            // Remove from project tokenIds array
            uint256[] storage arr = projects[projectId].tokenIds;
            for (uint256 i = 0; i < arr.length; i++) {
                if (arr[i] == tokenId) {
                    arr[i] = arr[arr.length - 1];
                    arr.pop();
                    break;
                }
            }
        }
        
        // Clear marketplace data
        priceOf[tokenId] = 0;
        isForSale[tokenId] = false;
        
        _burn(tokenId);
        emit NFTBurned(tokenId, msg.sender);
    }

    /**
     * @dev Set price for a token (only owner)
     */
    function listForSale(uint256 tokenId, uint256 price) external {
        require(_isAuthorized(ownerOf(tokenId), msg.sender, tokenId), "Not owner or approved");
        require(price > 0, "Price must be greater than 0");
        
        priceOf[tokenId] = price;
        isForSale[tokenId] = true;
        emit NFTListed(tokenId, price);
    }

    /**
     * @dev Remove token from sale (only owner)
     */
    function removeFromSale(uint256 tokenId) external {
        require(_isAuthorized(ownerOf(tokenId), msg.sender, tokenId), "Not owner or approved");
        
        priceOf[tokenId] = 0;
        isForSale[tokenId] = false;
    }

    /**
     * @dev Buy a token listed for sale
     */
    function buy(uint256 tokenId) external payable {
        require(isForSale[tokenId], "Token not for sale");
        require(msg.value == priceOf[tokenId], "Incorrect price");
        
        address seller = ownerOf(tokenId);
        require(seller != address(0), "Token does not exist");
        require(seller != msg.sender, "Cannot buy your own token");
        
        // Transfer ownership
        _transfer(seller, msg.sender, tokenId);
        
        // Clear sale data
        priceOf[tokenId] = 0;
        isForSale[tokenId] = false;
        
        // Transfer payment
        payable(seller).transfer(msg.value);
        
        emit NFTSold(tokenId, seller, msg.sender, msg.value);
    }

    /**
     * @dev Delete a project (only creator can do this)
     */
    function deleteProject(uint256 projectId) external {
        require(projects[projectId].exists, "Project does not exist");
        require(projects[projectId].creator == msg.sender, "Only creator can delete project");
        require(projects[projectId].currentSupply == 0, "Cannot delete project with minted NFTs");
        
        // Delete the project
        delete projects[projectId];
        
        // Note: We don't decrement nextProjectId to avoid breaking existing project IDs
        // The project will be marked as non-existent
    }

    /**
     * @dev Get total number of tokens minted
     */
    function totalSupply() external view returns (uint256) {
        return _tokenIds;
    }
}
