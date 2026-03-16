import React, { useState, useEffect, useMemo } from 'react';
import { useWallet, useConnection } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { PublicKey, SystemProgram } from '@solana/web3.js';
import { Program, AnchorProvider, BN } from '@coral-xyz/anchor';
import { LAMPORTS_PER_SOL } from '@solana/web3.js';

const PROGRAM_ID = new PublicKey('DTyaHsxSB9ystKLZKM85viXCk94fHTh7UXvamMjrcsa4');

function writeU64LE(buf, value) {
  let v = value;
  for (let i = 0; i < 8; i++) {
    buf[i] = v & 0xff;
    v = Math.floor(v / 256);
  }
}

function voucherPda(programId, voucherIndex) {
  const buf = Buffer.alloc(8);
  writeU64LE(buf, voucherIndex);
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from('voucher'), buf],
    programId
  );
  return pda;
}

function configPda(programId) {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from('config')],
    programId
  );
  return pda;
}

function App() {
  const { publicKey, signTransaction } = useWallet();
  const { connection } = useConnection();
  
  console.log('Wallet publicKey:', publicKey?.toString());
  const [balance, setBalance] = useState(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [idl, setIdl] = useState(null);
  const [config, setConfig] = useState(null);
  const [vouchers, setVouchers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState({ type: '', text: '' });

  const provider = useMemo(() => {
    if (!publicKey || !signTransaction || !connection) return null;
    return new AnchorProvider(connection, { publicKey, signTransaction }, { commitment: 'confirmed' });
  }, [connection, publicKey, signTransaction]);

  const program = useMemo(() => {
    if (!provider || !idl) return null;
    return new Program(idl, provider);
  }, [provider, idl]);

  useEffect(() => {
    fetch('/idl/electricity_solana.json')
      .then((r) => r.json())
      .then(setIdl)
      .catch(() => setStatus({ type: 'error', text: 'IDL 加载失败' }));
  }, []);

  useEffect(() => {
    if (!publicKey) {
      setBalance(null);
      return;
    }
    let cancelled = false;
    setBalanceLoading(true);
    connection.getBalance(publicKey).then((lamports) => {
      if (!cancelled) {
        setBalance(lamports / LAMPORTS_PER_SOL);
        setBalanceLoading(false);
      }
    }).catch(() => {
      if (!cancelled) setBalance(null);
      setBalanceLoading(false);
    });
    return () => { cancelled = true; };
  }, [connection, publicKey]);

  useEffect(() => {
    if (!program || !publicKey) {
      setConfig(null);
      setVouchers([]);
      return;
    }
    const configKey = configPda(program.programId);
    program.account.config.fetch(configKey).then((c) => {
      setConfig(c);
      const count = c.voucherCount ? c.voucherCount.toNumber() : c.voucher_count?.toNumber?.() ?? 0;
      if (count === 0) {
        setVouchers([]);
        return;
      }
      const list = [];
      const next = (i) => {
        if (i >= count) {
          setVouchers(list);
          return;
        }
        const vPda = voucherPda(program.programId, i);
        program.account.powerVoucher.fetch(vPda)
          .then((v) => list.push({ index: i, publicKey: vPda, account: v }))
          .catch(() => {})
          .finally(() => next(i + 1));
      };
      next(0);
    }).catch(() => {
      setConfig(null);
      setVouchers([]);
    });
  }, [program, publicKey]);

  const issueVoucher = async () => {
    if (!program || !publicKey || !config) {
      setStatus({ type: 'error', text: '请先连接钱包并确保程序已部署、Config 已初始化' });
      return;
    }
    const count = config.voucherCount ? config.voucherCount.toNumber() : config.voucher_count?.toNumber?.() ?? 0;
    const voucherIndex = new BN(count);
    const txHash = Array.from({ length: 32 }, () => Math.floor(Math.random() * 256));
    const voucherKey = voucherPda(program.programId, count);
    const configKey = configPda(program.programId);
    setLoading(true);
    setStatus({ type: 'info', text: '发行中…' });
    try {
      await program.methods
        .issueVoucher(voucherIndex, txHash)
        .accounts({
          voucher: voucherKey,
          config: configKey,
          issuer: publicKey,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      setStatus({ type: 'success', text: '发行成功' });
      const c = await program.account.config.fetch(configKey);
      setConfig(c);
      const v = await program.account.powerVoucher.fetch(voucherKey);
      setVouchers((prev) => [...prev, { index: count, publicKey: voucherKey, account: v }]);
    } catch (e) {
      const msg = e.message || '发行失败';
      const hint = /扣款|credit|insufficient|0x1/i.test(msg)
        ? ' 请确认：1) Phantom 网络为 Localhost；2) 终端执行 solana airdrop 2 给当前钱包'
        : '';
      setStatus({ type: 'error', text: msg + hint });
    } finally {
      setLoading(false);
    }
  };

  const buyVoucher = async (voucherPubkey, voucherAccount) => {
    if (!program || !publicKey) {
      setStatus({ type: 'error', text: '请先连接钱包' });
      return;
    }
    if (voucherAccount.issuer.equals(publicKey)) {
      setStatus({ type: 'error', text: '不能购买自己发行的凭证' });
      return;
    }
    const configKey = configPda(program.programId);
    setLoading(true);
    setStatus({ type: 'info', text: '购买中…' });
    try {
      await program.methods
        .buyVoucher()
        .accounts({
          voucher: voucherPubkey,
          config: configKey,
          buyer: publicKey,
          issuer: voucherAccount.issuer,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      setStatus({ type: 'success', text: '购买成功' });
      const v = await program.account.powerVoucher.fetch(voucherPubkey);
      setVouchers((prev) => prev.map((x) => x.publicKey.equals(voucherPubkey) ? { ...x, account: v } : x));
    } catch (e) {
      const msg = e.message || '购买失败';
      const hint = /扣款|credit|insufficient|0x1/i.test(msg)
        ? ' 请确认：1) Phantom 网络为 Localhost；2) 终端执行 solana airdrop 2 给当前钱包'
        : '';
      setStatus({ type: 'error', text: msg + hint });
    } finally {
      setLoading(false);
    }
  };

  const isSold = (v) => v.account?.isSold ?? v.account?.is_sold ?? false;

  return (
    <div className="container">
      <header className="header">
        <h1>Electricity Solana</h1>
        <p>去中心化电力凭证交易平台 · 连接钱包开始使用</p>
        <div style={{ marginTop: '20px' }}>
          <WalletMultiButton className="connect-wallet-btn" />
        </div>
      </header>

      <section className="wallet-section">
        <div className="wallet-info">
          {publicKey ? (
            <>
              <span className="wallet-address" title={publicKey.toString()}>
                {publicKey.toString().slice(0, 4)}...{publicKey.toString().slice(-4)}
              </span>
              {balanceLoading ? (
                <span className="wallet-balance">加载中...</span>
              ) : (
                <span className="wallet-balance">
                  {balance != null ? `${balance.toFixed(4)} SOL` : '—'}
                </span>
              )}
            </>
          ) : (
            <span className="wallet-address">连接钱包后可查看地址与余额</span>
          )}
        </div>
        {publicKey && balance !== null && balance < 0.01 && (
          <p style={{ color: '#fbbf24', marginTop: '8px', fontSize: '0.9rem' }}>
            本地网可在终端执行：solana airdrop 2（钱包切到 Localhost）
          </p>
        )}
      </section>

      {status.text && (
        <div className={`status-message ${status.type}`}>{status.text}</div>
      )}

      <main className="main-content">
        <div className="card">
          <h2>发行电力凭证</h2>
          <p style={{ color: '#6b7280', marginBottom: '20px' }}>
            发行方发行电力凭证，每张凭证对应 0.01 SOL（1 度电）。
          </p>
          <button
            type="button"
            className="btn btn-success"
            disabled={!program || !config || loading}
            onClick={issueVoucher}
          >
            {loading ? '处理中…' : '发行凭证'}
          </button>
        </div>
        <div className="card">
          <h2>购买电力凭证</h2>
          <p style={{ color: '#6b7280', marginBottom: '20px' }}>
            购买方支付 0.01 SOL 购买未售出的电力凭证，SOL 将转给发行方。
          </p>
          <div className="vouchers-grid" style={{ marginTop: '16px' }}>
            {vouchers.filter((v) => !isSold(v)).length === 0 && (
              <p style={{ color: '#6b7280' }}>暂无未售出凭证，请先发行或等待他人发行。</p>
            )}
            {vouchers.filter((v) => !isSold(v)).map((v) => (
              <div key={v.publicKey.toString()} className="voucher-card">
                <div className="voucher-header">
                  <span className="voucher-id">凭证 #{v.index}</span>
                  <span className="voucher-status available">可购买</span>
                </div>
                <p className="voucher-details" style={{ fontSize: '0.85rem', marginBottom: '12px' }}>
                  发行方：{v.account.issuer?.toString().slice(0, 4)}...{v.account.issuer?.toString().slice(-4)}
                </p>
                <button
                  type="button"
                  className="btn btn-success"
                  disabled={loading || (v.account.issuer && v.account.issuer.equals(publicKey))}
                  onClick={() => buyVoucher(v.publicKey, v.account)}
                >
                  购买 (0.01 SOL)
                </button>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
