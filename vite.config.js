import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vite';

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

const certPath = path.resolve(import.meta.dirname, 'certs/cert.pem');
const keyPath = path.resolve(import.meta.dirname, 'certs/key.pem');
const hasCerts = fs.existsSync(certPath) && fs.existsSync(keyPath);

export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 8443,
    strictPort: false,
    https: hasCerts
      ? {
          key: fs.readFileSync(keyPath),
          cert: fs.readFileSync(certPath),
        }
      : undefined,
  },
  plugins: [
    {
      name: 'print-lan-https-url',
      configureServer(server) {
        server.httpServer?.once('listening', () => {
          const addr = server.httpServer.address();
          const port = typeof addr === 'object' && addr ? addr.port : 8443;
          const proto = hasCerts ? 'https' : 'http';
          const ips = getLanAddresses();
          console.log('\n🎆 New Year\'s 2027 Dog-Friendly Silent AR ready!');
          for (const ip of ips) {
            console.log(`   📱 Phone URL: ${proto}://${ip}:${port}`);
          }
          console.log(`   💻 Local URL: ${proto}://localhost:${port}\n`);
        });
      },
    },
  ],
});
