import { NextRequest, NextResponse } from 'next/server';
import { Connection, PublicKey } from '@solana/web3.js';
import {
  getBatchedMarketsWithSparkline,
  getTokenPools,
} from '@/lib/coingecko/client';
import {
  CATALOG_BY_MINT,
  type PortfolioHoldingInput,
} from '@/lib/solana/catalog';

export const dynamic = 'force-dynamic';

const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const TOKEN_2022_PROGRAM_ID = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const address = searchParams.get('address')?.trim();
  if (!address) {
    return NextResponse.json({ error: 'Provide ?address=<SolanaPubkey>' }, { status: 400 });
  }

  let pubkey: PublicKey;
  try {
    pubkey = new PublicKey(address);
  } catch {
    return NextResponse.json({ error: 'Invalid Solana public key.' }, { status: 400 });
  }

  const rpcUrl =
    process.env.SOLANA_RPC_URL?.trim() || 'https://api.mainnet-beta.solana.com';
  const connection = new Connection(rpcUrl, 'confirmed');

  try {
    const [lamports, splAccounts, token2022Accounts] = await Promise.all([
      connection.getBalance(pubkey),
      connection.getParsedTokenAccountsByOwner(pubkey, { programId: TOKEN_PROGRAM_ID }),
      connection
        .getParsedTokenAccountsByOwner(pubkey, { programId: TOKEN_2022_PROGRAM_ID })
        .catch(() => ({ value: [] })),
    ]);

    const balancesByMint = new Map<string, number>();
    const solUi = lamports / 1_000_000_000;
    if (solUi > 0.001) {
      balancesByMint.set('So11111111111111111111111111111111111111112', solUi);
    }

    const allTokenAccs = [...splAccounts.value, ...token2022Accounts.value];
    for (const acc of allTokenAccs) {
      const info = acc.account.data.parsed?.info as
        | { mint?: string; tokenAmount?: { uiAmount?: number } }
        | undefined;
      const mint = info?.mint;
      const amt = info?.tokenAmount?.uiAmount ?? 0;
      if (mint && amt > 0) {
        balancesByMint.set(mint, (balancesByMint.get(mint) ?? 0) + amt);
      }
    }

    const knownIds = ['solana'];
    for (const mint of balancesByMint.keys()) {
      const cat = CATALOG_BY_MINT.get(mint);
      if (cat) knownIds.push(cat.coingeckoId);
    }
    const mktsEnv = await getBatchedMarketsWithSparkline(knownIds);
    const priceById = new Map(mktsEnv.data.map((m) => [m.id, m.currentPrice]));

    const holdings: PortfolioHoldingInput[] = [];
    let unmappedInspects = 0;

    for (const [mint, qty] of balancesByMint.entries()) {
      const cat = CATALOG_BY_MINT.get(mint);
      if (cat) {
        const px = priceById.get(cat.coingeckoId) ?? (cat.assetClass === 'stable' ? 1 : 0);
        const notionalUsd = qty * px;
        if (notionalUsd >= 1) {
          holdings.push({
            id: `${cat.symbol.toLowerCase()}-${mint.slice(0, 4)}`,
            symbol: cat.symbol,
            name: cat.name,
            coingeckoId: cat.coingeckoId,
            mintAddress: mint,
            poolAddress: cat.poolAddress,
            assetClass: cat.assetClass,
            notionalUsd: Number(notionalUsd.toFixed(2)),
          });
        }
      } else if (unmappedInspects < 4) {
        unmappedInspects++;
        const poolsEnv = await getTokenPools(mint);
        const topPool = poolsEnv.data[0];
        if (topPool && topPool.priceUsd > 0) {
          const notionalUsd = qty * topPool.priceUsd;
          if (notionalUsd >= 5) {
            holdings.push({
              id: `${topPool.baseSymbol.toLowerCase()}-${mint.slice(0, 4)}`,
              symbol: topPool.baseSymbol,
              name: topPool.baseName,
              coingeckoId: topPool.coingeckoCoinId,
              mintAddress: mint,
              poolAddress: topPool.address,
              assetClass: 'crypto',
              notionalUsd: Number(notionalUsd.toFixed(2)),
            });
          }
        }
      }
    }

    holdings.sort((a, b) => b.notionalUsd - a.notionalUsd);

    return NextResponse.json({
      data: {
        walletAddress: address,
        solBalance: solUi,
        tokenAccountCount: allTokenAccs.length,
        holdings,
      },
      meta: mktsEnv.meta,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Solana RPC error: ${err.message}`
            : 'Unable to fetch Solana wallet balances.',
      },
      { status: 502 }
    );
  }
}
