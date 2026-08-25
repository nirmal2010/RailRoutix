const http = require('http');
const net = require('net');
const url = require('url');

// Create an HTTP tunneling proxy server
const server = http.createServer((req, res) => {
  const reqUrl = url.parse(req.url);
  const options = {
    hostname: reqUrl.hostname,
    port: reqUrl.port || 80,
    path: reqUrl.path,
    method: req.method,
    headers: req.headers
  };
  const proxyReq = http.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res);
  });
  req.pipe(proxyReq);
  proxyReq.on('error', (err) => {
    res.writeHead(500);
    res.end(err.message);
  });
});

// Handle HTTPS CONNECT tunnel requests
server.on('connect', (req, clientSocket, head) => {
  const reqUrl = url.parse('http://' + req.url);
  const target = `${reqUrl.hostname}:${reqUrl.port || 443}`;
  console.log(`[CONNECT] Proxying to ${target}...`);
  
  const serverSocket = net.connect(reqUrl.port || 443, reqUrl.hostname, () => {
    console.log(`[CONNECT] Connected to ${target}`);
    clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    serverSocket.write(head);
    serverSocket.pipe(clientSocket);
    clientSocket.pipe(serverSocket);
  });
  
  serverSocket.on('error', (err) => {
    console.error(`[CONNECT ERROR] Target connection failed to ${target}:`, err.message);
    clientSocket.end();
  });
  clientSocket.on('error', (err) => {
    console.error(`[CONNECT ERROR] Client connection failed to ${target}:`, err.message);
    serverSocket.end();
  });
});

const PORT = 8899;
server.listen(PORT, () => {
  console.log(`Local Home Proxy Server is running on http://localhost:${PORT}`);
  console.log(`Keep this script running while testing your backend on Vercel.`);
});
