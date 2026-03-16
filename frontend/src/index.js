import React, { useMemo } from 'react';
import ReactDOM from 'react-dom/client';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { WalletAdapterNetwork } from '@solana/wallet-adapter-base';
import { clusterApiUrl } from '@solana/web3.js';
import { PhantomWalletAdapter, SolflareWalletAdapter } from '@solana/wallet-adapter-wallets';

import './index.css';
import '@solana/wallet-adapter-react-ui/styles.css';
import App from './App';

// 环境变量 REACT_APP_SOLANA_NETWORK=localnet 时连本地验证器，否则用 Devnet
const LOCALNET_RPC = 'http://127.0.0.1:8899';

function WalletWrapper() {
  const endpoint = useMemo(() => {
    if (process.env.REACT_APP_SOLANA_NETWORK === 'localnet') {
      return LOCALNET_RPC;
    }
    return clusterApiUrl(WalletAdapterNetwork.Devnet);
  }, []);
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect={false}>
        <WalletModalProvider>
          <App />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <WalletWrapper />
  </React.StrictMode>
);
