const http = require('http');
const https = require('https');
const url = require('url');

// Create a reverse proxy server
const server = http.createServer((req, res) => {
  const targetUrl = 'https://www.irctc.co.in' + req.url;
  console.log(`[REVERSE PROXY] Forwarding request to: ${targetUrl}`);

  const parsedUrl = url.parse(targetUrl);
  
  // Clone incoming headers
  const headers = { ...req.headers };
  
  // Override the host header to match the target site
  headers['host'] = 'www.irctc.co.in';
  
  // Strip out tunnel-specific headers to avoid forwarding them
  delete headers['x-forwarded-proto'];
  delete headers['x-forwarded-for'];
  delete headers['x-forwarded-host'];
  delete headers['x-forwarded-port'];
  delete headers['x-real-ip'];

  const options = {
    hostname: parsedUrl.hostname,
    port: 443,
    path: parsedUrl.path,
    method: req.method,
    headers: headers
  };

  const proxyReq = https.request(options, (proxyRes) => {
    // Forward the response headers and status code back to Vercel
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res);
  });

  // Forward the request body (payload) if any
  req.pipe(proxyReq);

  proxyReq.on('error', (err) => {
    console.error(`[REVERSE PROXY ERROR] Failed to forward to ${targetUrl}:`, err.message);
    res.writeHead(500);
    res.end(err.message);
  });
});

const PORT = 8899;
server.listen(PORT, () => {
  console.log(`Local Home Reverse Proxy is running on http://localhost:${PORT}`);
  console.log(`This proxy will forward web requests directly to IRCTC using your home IP address.`);
});
