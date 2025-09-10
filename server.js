const express = require('express');
const multer = require('multer');
const lighthouse = require('@lighthouse-web3/sdk');
const path = require('path');
const cors = require('cors');

const app = express();
const port = 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Serve static files from public directory
app.use(express.static('public'));

// Configure multer for file uploads
const upload = multer({ 
  dest: 'uploads/',
  limits: {
    fileSize: 100 * 1024 * 1024 // 100MB limit
  }
});

// Lighthouse API key
// const LIGHTHOUSE_API_KEY = 'ab956a03.2b72e1c6747a4a1d894e5807964c3a81';
const LIGHTHOUSE_API_KEY = '9a40c77e.64abeffb19ae46d7a221f6218e0f27ea';

// Upload endpoint
app.post('/api/upload', upload.array('files'), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

    console.log('[SERVER] Uploading files:', req.files.map(f => f.originalname));

    const results = [];
    for (const file of req.files) {
      try {
        const response = await lighthouse.upload(file.path, LIGHTHOUSE_API_KEY);
        console.log('[SERVER] Upload successful for:', file.originalname, response.data.Hash);
        results.push({
          originalName: file.originalname,
          hash: response.data.Hash,
          size: response.data.Size
        });
      } catch (error) {
        console.error('[SERVER] Upload failed for:', file.originalname, error);
        results.push({
          originalName: file.originalname,
          error: error.message
        });
      }
    }

    // Return the first file's hash (for single file uploads)
    const firstResult = results[0];
    if (firstResult.hash) {
      res.json({
        data: {
          Hash: firstResult.hash,
          Name: firstResult.originalName,
          Size: firstResult.size
        }
      });
    } else {
      res.status(500).json({ error: 'Upload failed', details: results });
    }

  } catch (error) {
    console.error('[SERVER] Upload error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'NFT Platform server is running' });
});

// Serve index.html for all routes (SPA support)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(port, () => {
  console.log(`🚀 NFT Platform server running on http://localhost:${port}`);
  console.log(`📁 Serving frontend from: ${path.join(__dirname, 'public')}`);
  console.log(`🔗 Health check: http://localhost:${port}/api/health`);
  console.log(`📤 Upload endpoint: http://localhost:${port}/api/upload`);
}); 